/**
 * Unified async CAS RPC client for Euler Forge.
 * Automatically uses Tauri v2 IPC when running inside Windows 11 desktop shell,
 * and falls back cleanly to local HTTP worker (127.0.0.1:18421) during Vite dev/QA.
 */

const HTTP_ENDPOINT = 'http://127.0.0.1:18421/rpc';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export interface CasRpcResponse {
  ok: boolean;
  error?: string;
}

export async function casRpc<T extends CasRpcResponse = CasRpcResponse>(
  method: string,
  params: Record<string, unknown> = {}
): Promise<T> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const res = await invoke<T>('cas_rpc', { method, params });
    if (!res || (res as CasRpcResponse).ok === false) {
      throw new Error((res as CasRpcResponse)?.error || `CAS RPC failed: ${method}`);
    }
    return res;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  let resp: Response;
  try {
    resp = await fetch(HTTP_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`CAS timeout (15s): ${method}`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
  if (!resp.ok) {
    throw new Error(`CAS HTTP ${resp.status}: ${method}`);
  }
  const data = (await resp.json()) as T;
  if (!data.ok) {
    throw new Error(data.error || `CAS RPC error: ${method}`);
  }
  return data;
}

export async function pingCas(): Promise<{ ok: boolean; sympy?: string; mode: 'tauri' | 'http' }> {
  const mode: 'tauri' | 'http' = isTauriRuntime() ? 'tauri' : 'http';
  try {
    const res = await casRpc<{ ok: boolean; sympy?: string }>('ping');
    return { ok: !!res.ok, sympy: res.sympy, mode };
  } catch {
    return { ok: false, mode };
  }
}
