import { useEffect, useState } from 'react';
import {
  X,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Package,
} from 'lucide-react';
import {
  checkForUpdates,
  getAppUpdateInfo,
  installNativeUpdate,
  launchPortableUpdater,
  openReleaseUrl,
  type AppUpdateInfo,
  type UpdateCheckResult,
} from '../../../core/update/updater';
import type { I18nStrings } from '../../../ui/i18n';

interface UpdateModalProps {
  strings: I18nStrings;
  onClose: () => void;
  onUpdateDetected?: (hasUpdate: boolean) => void;
}

export function UpdateModal({ strings, onClose, onUpdateDetected }: UpdateModalProps) {
  const [info, setInfo] = useState<AppUpdateInfo | null>(null);
  const [checking, setChecking] = useState(true);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [phase, setPhase] = useState<'downloading' | 'installing' | null>(null);

  async function runCheck() {
    setChecking(true);
    setError(null);
    try {
      const appInfo = await getAppUpdateInfo();
      setInfo(appInfo);
      const res = await checkForUpdates();
      setResult(res);
      onUpdateDetected?.(res.hasUpdate);
    } catch (err) {
      setError(err instanceof Error ? err.message : strings.updateCheckFailed);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    void runCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAction() {
    if (!result) return;
    setError(null);
    if (result.mode === 'native' && result.nativeHandle) {
      setInstalling(true);
      try {
        await installNativeUpdate(result, (pct, ph) => {
          setProgressPct(pct);
          setPhase(ph);
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : strings.updateCheckFailed);
        setInstalling(false);
        setPhase(null);
      }
      return;
    }
    if (result.mode === 'portable') {
      setInstalling(true);
      setPhase('installing');
      try {
        await launchPortableUpdater();
      } catch (err) {
        setError(err instanceof Error ? err.message : strings.updateCheckFailed);
        setInstalling(false);
        setPhase(null);
      }
      return;
    }
    await openReleaseUrl(result.releaseUrl);
  }

  return (
    <div className="modal-backdrop" onClick={installing ? undefined : onClose} data-testid="update-modal">
      <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Download size={18} color="var(--teal)" />
            {strings.updateTitle}
          </div>
          {!installing && (
            <button type="button" className="ctrl-btn icon-only" onClick={onClose}>
              <X size={15} />
            </button>
          )}
        </div>

        {/* Version + mode strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: '8px 12px',
            marginBottom: 12,
            fontSize: 12,
          }}
        >
          <span style={{ color: 'var(--text-sec)' }}>
            {strings.currentVersion}: <strong className="math-ltr" style={{ color: '#fff' }}>v{info?.version ?? result?.currentVersion ?? '...'}</strong>
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              fontWeight: 700,
              color: info?.is_portable ? 'var(--amber)' : 'var(--teal)',
            }}
          >
            <Package size={12} />
            {info?.is_portable
              ? 'Portable'
              : info?.updater_plugin_enabled
                ? 'Auto-Update'
                : 'Installer'}
          </span>
        </div>

        {checking && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '24px 0', color: 'var(--text-sec)' }}>
            <div className="spinner" style={{ width: 22, height: 22, borderWidth: 2 }} />
            <span style={{ fontSize: 13 }}>{strings.checkingUpdates}</span>
          </div>
        )}

        {!checking && error && (
          <div className="feedback-strip trap" style={{ marginBottom: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} />
              {error}
            </span>
          </div>
        )}

        {!checking && result && !result.hasUpdate && (
          <div className="feedback-strip ok" style={{ marginBottom: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <CheckCircle2 size={15} />
              {strings.upToDate} (<span className="math-ltr">v{result.currentVersion}</span>)
            </span>
          </div>
        )}

        {!checking && result && result.hasUpdate && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
            <div className="feedback-strip warn">
              <span>
                {strings.updateAvailable}: <strong className="math-ltr">v{result.latestVersion}</strong>
              </span>
            </div>
            {result.notes && (
              <div
                style={{
                  maxHeight: 170,
                  overflowY: 'auto',
                  background: '#070b14',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  fontSize: 11.5,
                  color: 'var(--text-sec)',
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.55,
                  direction: 'ltr',
                  textAlign: 'left',
                }}
              >
                {result.notes}
              </div>
            )}
            {result.mode === 'manual' && !info?.is_portable && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                {strings.updateManualHint}
              </div>
            )}
            {result.mode === 'portable' && (
              <div style={{ fontSize: 11, color: 'var(--amber)', lineHeight: 1.45 }}>
                {strings.updatePortableHint}
              </div>
            )}
          </div>
        )}

        {installing && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, color: 'var(--teal)', marginBottom: 6, fontWeight: 700 }}>
              {phase === 'installing'
                ? strings.updateInstalling
                : progressPct !== null
                  ? `${strings.updateDownloading} ${progressPct}%`
                  : strings.updateDownloading}
            </div>
            <div style={{ height: 8, borderRadius: 99, background: 'var(--bg-card)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${progressPct ?? 65}%`,
                  background: 'linear-gradient(90deg, var(--teal), var(--green))',
                  transition: 'width 180ms ease',
                }}
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <button
            type="button"
            className="ctrl-btn"
            disabled={checking || installing}
            onClick={() => void runCheck()}
          >
            <RefreshCw size={13} />
            {strings.recheckUpdates}
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            {!installing && (
              <button type="button" className="ctrl-btn" onClick={onClose}>
                {strings.cancel}
              </button>
            )}
            {result?.hasUpdate && (
              <button
                type="button"
                className="tool-btn green"
                disabled={installing}
                data-testid="btn-install-update"
                onClick={() => void handleAction()}
              >
                {result.mode === 'manual' ? <ExternalLink size={13} /> : <Download size={13} />}
                {result.mode === 'native'
                  ? strings.updateNowBtn
                  : result.mode === 'portable'
                    ? strings.updatePortableBtn
                    : strings.openReleaseBtn}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
