use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{Manager, RunEvent, State};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct CasProcess {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    next_id: u64,
}

impl CasProcess {
    fn kill_clean(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Clone)]
pub struct CasManager {
    inner: Arc<Mutex<Option<CasProcess>>>,
    resource_dir: Arc<Mutex<Option<PathBuf>>>,
}

impl CasManager {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(None)),
            resource_dir: Arc::new(Mutex::new(None)),
        }
    }

    pub fn set_resource_dir(&self, dir: PathBuf) {
        if let Ok(mut guard) = self.resource_dir.lock() {
            *guard = Some(dir);
        }
    }

    fn resolve_sidecar_exe(&self) -> Option<PathBuf> {
        let exe_name = if cfg!(target_os = "windows") {
            "euler-cas.exe"
        } else {
            "euler-cas"
        };

        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Ok(guard) = self.resource_dir.lock() {
            if let Some(rd) = guard.as_ref() {
                candidates.push(rd.join("cas-engine").join(exe_name));
                candidates.push(rd.join("resources").join("cas-engine").join(exe_name));
            }
        }
        if let Ok(curr_exe) = std::env::current_exe() {
            if let Some(parent) = curr_exe.parent() {
                candidates.push(parent.join("cas-engine").join(exe_name));
                candidates.push(parent.join("resources").join("cas-engine").join(exe_name));
            }
        }
        candidates.into_iter().find(|p| p.exists())
    }

    fn spawn_worker(&self) -> Result<CasProcess, String> {
        let mut cmd = if let Some(exe_path) = self.resolve_sidecar_exe() {
            let mut c = Command::new(exe_path);
            c.arg("--stdio");
            c
        } else {
            // Development fallback: locate python-cas/cas_worker.py from cwd, parent, or crate root
            let mut script_candidates = vec![
                PathBuf::from("python-cas/cas_worker.py"),
                PathBuf::from("../python-cas/cas_worker.py"),
            ];
            let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
            if let Some(root) = manifest_dir.parent() {
                script_candidates.push(root.join("python-cas").join("cas_worker.py"));
            }
            let script = script_candidates
                .into_iter()
                .find(|p| p.exists())
                .unwrap_or_else(|| PathBuf::from("python-cas/cas_worker.py"));
            let py_bin = if cfg!(target_os = "windows") {
                "python"
            } else {
                "python3"
            };
            let mut c = Command::new(py_bin);
            c.arg(script).arg("--stdio");
            c
        };

        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to launch SymPy CAS sidecar: {e}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to open CAS stdin".to_string())?;
        let stdout_raw = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to open CAS stdout".to_string())?;
        let stderr_tail = Arc::new(Mutex::new(String::new()));
        if let Some(se) = child.stderr.take() {
            let tail_clone = Arc::clone(&stderr_tail);
            std::thread::spawn(move || {
                use std::io::Read;
                let mut reader = se;
                let mut buf = [0u8; 512];
                while let Ok(n) = reader.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    if let Ok(mut guard) = tail_clone.lock() {
                        let chunk = String::from_utf8_lossy(&buf[..n]);
                        guard.push_str(&chunk);
                        if guard.len() > 2048 {
                            let drop_to = guard.len() - 2048;
                            let safe_start = guard
                                .char_indices()
                                .find(|(idx, _)| *idx >= drop_to)
                                .map(|(idx, _)| idx)
                                .unwrap_or(guard.len());
                            guard.drain(..safe_start);
                        }
                    }
                }
            });
        }
        let mut stdout = BufReader::new(stdout_raw);

        // Wait for {"event":"ready"} handshake line
        let mut ready_line = String::new();
        stdout
            .read_line(&mut ready_line)
            .map_err(|e| format!("CAS handshake read failed: {e}"))?;
        if !ready_line.contains("ready") {
            let _ = child.kill();
            let _ = child.wait();
            let detail = stderr_tail
                .lock()
                .map(|s| s.trim().to_string())
                .unwrap_or_default();
            return if detail.is_empty() {
                Err(format!("Unexpected CAS handshake: {}", ready_line.trim()))
            } else {
                Err(format!(
                    "Unexpected CAS handshake: {} ({})",
                    ready_line.trim(),
                    detail
                ))
            };
        }

        Ok(CasProcess {
            child,
            stdin,
            stdout,
            next_id: 1,
        })
    }

    pub fn call(&self, method: String, params: Value) -> Result<Value, String> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "CAS mutex poisoned".to_string())?;

        // Check if existing process is alive
        let needs_spawn = match guard.as_mut() {
            None => true,
            Some(proc_state) => match proc_state.child.try_wait() {
                Ok(None) => false,
                _ => {
                    proc_state.kill_clean();
                    true
                }
            },
        };

        if needs_spawn {
            *guard = Some(self.spawn_worker()?);
        }

        let proc_state = guard.as_mut().unwrap();
        let req_id = proc_state.next_id;
        proc_state.next_id += 1;

        let req = json!({
            "id": req_id,
            "method": method,
            "params": params
        });
        let mut line = serde_json::to_string(&req).map_err(|e| e.to_string())?;
        line.push('\n');

        proc_state
            .stdin
            .write_all(line.as_bytes())
            .and_then(|_| proc_state.stdin.flush())
            .map_err(|e| format!("CAS write error: {e}"))?;

        let mut resp_line = String::new();
        let n = proc_state
            .stdout
            .read_line(&mut resp_line)
            .map_err(|e| format!("CAS read error: {e}"))?;
        if n == 0 {
            proc_state.kill_clean();
            *guard = None;
            return Err("CAS sidecar closed unexpectedly".to_string());
        }

        let parsed: Value =
            serde_json::from_str(&resp_line).map_err(|e| format!("Invalid CAS JSON: {e}"))?;
        Ok(parsed
            .get("result")
            .cloned()
            .unwrap_or_else(|| json!({"ok": false, "error": "Missing result field"})))
    }

    pub fn shutdown(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(mut p) = guard.take() {
                p.kill_clean();
            }
        }
    }
}

#[tauri::command]
async fn cas_rpc(
    state: State<'_, CasManager>,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let mgr = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || mgr.call(method, params))
        .await
        .map_err(|e| format!("CAS worker task failed: {e}"))?
}

#[tauri::command]
fn get_app_info() -> Value {
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()));
    let bat_path = exe_dir.as_ref().map(|d| d.join("update-portable.bat"));
    let ps_path = exe_dir.as_ref().map(|d| d.join("update-portable.ps1"));
    let has_portable_updater = matches!(
        (bat_path.as_ref(), ps_path.as_ref()),
        (Some(b), Some(p)) if b.exists() && p.exists()
    );
    let updater_plugin_enabled = cfg!(feature = "updater");
    json!({
        "version": env!("CARGO_PKG_VERSION"),
        "is_portable": has_portable_updater,
        "has_portable_updater": has_portable_updater,
        "updater_plugin_enabled": updater_plugin_enabled
    })
}

#[tauri::command]
fn run_portable_updater(app: tauri::AppHandle, state: State<'_, CasManager>) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let exe_dir = std::env::current_exe()
            .map_err(|e| format!("Failed to locate executable: {e}"))?
            .parent()
            .ok_or_else(|| "Failed to locate app directory".to_string())?
            .to_path_buf();
        let ps_path = exe_dir.join("update-portable.ps1");
        if !ps_path.exists() {
            return Err("update-portable.ps1 not found next to EulerForge.exe".to_string());
        }
        let pid = std::process::id();
        const CREATE_NEW_CONSOLE: u32 = 0x00000010;
        Command::new("powershell")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                &ps_path.to_string_lossy(),
                "-WaitPid",
                &pid.to_string(),
            ])
            .current_dir(&exe_dir)
            .creation_flags(CREATE_NEW_CONSOLE)
            .spawn()
            .map_err(|e| format!("Failed to start portable updater: {e}"))?;
        state.shutdown();
        app.exit(0);
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state);
        Err("Portable updater script is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/Ayoubvvch/euler-forge") {
        return Err("Blocked non-repository URL".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {e}"))?;
        return Ok(());
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {e}"))?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {e}"))?;
        return Ok(());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cas_mgr = CasManager::new();
    let cas_setup = cas_mgr.clone();
    let cas_exit = cas_mgr.clone();

    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .manage(cas_mgr);

    #[cfg(feature = "updater")]
    {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    builder
        .setup(move |app| {
            if let Ok(rd) = app.path().resource_dir() {
                cas_setup.set_resource_dir(rd);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            cas_rpc,
            get_app_info,
            run_portable_updater,
            open_external_url
        ])
        .build(tauri::generate_context!())
        .expect("error while building Euler Forge")
        .run(move |_app, event| {
            if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
                cas_exit.shutdown();
            }
        });
}
