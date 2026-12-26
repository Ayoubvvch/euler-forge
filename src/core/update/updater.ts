/**
 * Unified Update Manager for Euler Forge.
 *
 * - Default behavior: 100% offline (NEVER contacts the network until the user clicks Update).
 * - Installer (NSIS/MSI) with signed updater feature: 1-click downloadAndInstall + relaunch().
 * - Portable Win64 build: triggers bundled update-portable.ps1 (detached) to swap binaries safely.
 * - Fallback (unsigned build or browser dev): checks GitHub Releases API & links to latest release.
 */

export const REPO_SLUG = 'Ayoubvvch/euler-forge';
export const RELEASES_LATEST_URL = `https://github.com/${REPO_SLUG}/releases/latest`;
const GITHUB_API_LATEST = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;
export const FALLBACK_VERSION = '1.4.0';

export interface AppUpdateInfo {
  version: string;
  is_portable: boolean;
  has_portable_updater: boolean;
  updater_plugin_enabled: boolean;
}

export type UpdateCheckMode = 'native' | 'portable' | 'manual';

export interface UpdateCheckResult {
  mode: UpdateCheckMode;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  notes: string;
  pubDate: string;
  releaseUrl: string;
  portableAvailable: boolean;
  nativeHandle?: {
    downloadAndInstall: (onEvent?: (ev: NativeDownloadEvent) => void) => Promise<void>;
  };
}

export interface NativeDownloadEvent {
  event: 'Started' | 'Progress' | 'Finished';
  data?: {
    contentLength?: number;
    chunkLength?: number;
  };
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0].split('+')[0];
  const parts = cleaned.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/** Returns >0 if a > b, <0 if a < b, 0 if equal. */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export async function getAppUpdateInfo(): Promise<AppUpdateInfo> {
  if (!isTauriRuntime()) {
    return {
      version: FALLBACK_VERSION,
      is_portable: false,
      has_portable_updater: false,
      updater_plugin_enabled: false,
    };
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<AppUpdateInfo>('get_app_info');
  } catch {
    return {
      version: FALLBACK_VERSION,
      is_portable: false,
      has_portable_updater: false,
      updater_plugin_enabled: false,
    };
  }
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const info = await getAppUpdateInfo();

  // 1. Non-portable desktop builds with compiled signed updater plugin
  if (isTauriRuntime() && !info.is_portable && info.updater_plugin_enabled) {
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      if (update) {
        return {
          mode: 'native',
          currentVersion: info.version,
          latestVersion: update.version,
          hasUpdate: true,
          notes: update.body ?? '',
          pubDate: update.date ?? '',
          releaseUrl: RELEASES_LATEST_URL,
          portableAvailable: false,
          nativeHandle: {
            downloadAndInstall: (onEvent) => update.downloadAndInstall(onEvent),
          },
        };
      }
      return {
        mode: 'native',
        currentVersion: info.version,
        latestVersion: info.version,
        hasUpdate: false,
        notes: '',
        pubDate: '',
        releaseUrl: RELEASES_LATEST_URL,
        portableAvailable: false,
      };
    } catch {
      // Fall through cleanly to GitHub Releases API check
    }
  }

  // 2. GitHub Releases API check (used by Portable, unsigned installers, and dev mode)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let data: {
    tag_name?: string;
    body?: string;
    published_at?: string;
    html_url?: string;
    assets?: Array<{ name?: string }>;
  };
  try {
    const resp = await fetch(GITHUB_API_LATEST, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`GitHub API HTTP ${resp.status}`);
    }
    data = (await resp.json()) as typeof data;
  } finally {
    clearTimeout(timer);
  }

  const latestRaw = String(data.tag_name ?? info.version).replace(/^v/i, '');
  const hasUpdate = compareSemver(latestRaw, info.version) > 0;
  const portableAsset = (data.assets ?? []).some((a) => a.name === 'Euler-Forge-Portable-win64.zip');
  const canAutoPortable = info.has_portable_updater && portableAsset;

  return {
    mode: canAutoPortable ? 'portable' : 'manual',
    currentVersion: info.version,
    latestVersion: latestRaw,
    hasUpdate,
    notes: String(data.body ?? ''),
    pubDate: String(data.published_at ?? ''),
    releaseUrl: String(data.html_url || RELEASES_LATEST_URL),
    portableAvailable: portableAsset,
  };
}

export async function installNativeUpdate(
  result: UpdateCheckResult,
  onProgress: (pct: number | null, phase: 'downloading' | 'installing') => void
): Promise<void> {
  if (!result.nativeHandle) throw new Error('Native updater handle missing');
  let total = 0;
  let downloaded = 0;
  onProgress(0, 'downloading');
  await result.nativeHandle.downloadAndInstall((ev) => {
    if (ev.event === 'Started') {
      total = ev.data?.contentLength ?? 0;
      downloaded = 0;
      onProgress(total > 0 ? 0 : null, 'downloading');
    } else if (ev.event === 'Progress') {
      downloaded += ev.data?.chunkLength ?? 0;
      onProgress(total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null, 'downloading');
    } else if (ev.event === 'Finished') {
      onProgress(100, 'installing');
    }
  });
  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}

export async function launchPortableUpdater(): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error('Portable updater requires the Windows desktop app.');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('run_portable_updater');
}

export async function openReleaseUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_external_url', { url });
      return;
    } catch {
      // fallback below
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
