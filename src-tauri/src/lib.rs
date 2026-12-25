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
            // Development fallback: run Python script directly
            let script = PathBuf::from("python-cas/cas_worker.py");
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
            .stderr(Stdio::null());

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
        let mut stdout = BufReader::new(stdout_raw);

        // Wait for {"event":"ready"} handshake line
        let mut ready_line = String::new();
        stdout
            .read_line(&mut ready_line)
            .map_err(|e| format!("CAS handshake read failed: {e}"))?;
        if !ready_line.contains("ready") {
            let _ = child.kill();
            return Err(format!("Unexpected CAS handshake: {}", ready_line.trim()));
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cas_mgr = CasManager::new();
    let cas_setup = cas_mgr.clone();
    let cas_exit = cas_mgr.clone();

    tauri::Builder::default()
        .manage(cas_mgr)
        .setup(move |app| {
            if let Ok(rd) = app.path().resource_dir() {
                cas_setup.set_resource_dir(rd);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![cas_rpc])
        .build(tauri::generate_context!())
        .expect("error while building Euler Forge")
        .run(move |_app, event| {
            if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
                cas_exit.shutdown();
            }
        });
}
