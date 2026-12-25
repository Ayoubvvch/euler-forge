import { X, Trophy, ShieldAlert, Flame, Trash2, Play } from 'lucide-react';
import {
  LIMITS_TECHNIQUE_IDS,
  type EulerProgressData,
  type SavedCustomLimit,
} from '../../../core/storage/progressStore';
import type { I18nStrings } from '../../../ui/i18n';

interface MasteryDrawerProps {
  progress: EulerProgressData;
  strings: I18nStrings;
  onClose: () => void;
  onLoadCustom: (item: SavedCustomLimit) => void;
  onDeleteCustom: (id: string) => void;
}

export function MasteryDrawer({
  progress,
  strings,
  onClose,
  onLoadCustom,
  onDeleteCustom,
}: MasteryDrawerProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Trophy size={18} color="var(--amber)" />
            {strings.masteryTitle}
          </div>
          <button type="button" className="ctrl-btn icon-only" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {/* Summary KPIs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 16 }}>
          <div className="mastery-tile">
            <Trophy size={16} color="var(--green)" />
            <strong style={{ fontSize: 20 }}>{progress.totalShattered}</strong>
            <span style={{ fontSize: 11, color: 'var(--text-sec)' }}>{strings.totalShattered}</span>
          </div>
          <div className="mastery-tile">
            <strong style={{ fontSize: 20, color: 'var(--teal)' }}>{progress.pureSoloCount}</strong>
            <span style={{ fontSize: 11, color: 'var(--text-sec)' }}>
              {strings.pureSolo} ({progress.perfect20Count ?? 0} ★20/20)
            </span>
          </div>
          <div className="mastery-tile">
            <ShieldAlert size={16} color="var(--red)" />
            <strong style={{ fontSize: 20 }}>{progress.trapsImmunity}</strong>
            <span style={{ fontSize: 11, color: 'var(--text-sec)' }}>{strings.trapImmunity}</span>
          </div>
          <div className="mastery-tile">
            <Flame size={16} color="var(--amber)" />
            <strong style={{ fontSize: 20 }}>{progress.streak}</strong>
            <span style={{ fontSize: 11, color: 'var(--text-sec)' }}>{strings.streak} (max {progress.bestStreak})</span>
          </div>
        </div>

        {/* 9 Technique Mastery Rings */}
        <div className="mastery-grid" style={{ marginBottom: 16 }}>
          {LIMITS_TECHNIQUE_IDS.map((tid) => {
            const st = progress.byTechnique[tid] ?? { shattered: 0, pureSolo: 0, trapsCaught: 0, bestSteps: null };
            const pct = Math.min(100, st.shattered * 20);
            const deg = (pct / 100) * 360;
            return (
              <div key={tid} className="mastery-tile">
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: '50%',
                    background: `conic-gradient(var(--teal) ${deg}deg, rgba(148,163,184,0.14) ${deg}deg)`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: 'var(--bg-card)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {st.shattered}
                  </div>
                </div>
                <span style={{ fontSize: 11.5, fontWeight: 700 }}>{strings.techniques[tid]}</span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  Solo {st.pureSolo} {st.bestSteps ? `• Best ${st.bestSteps}st` : ''}
                </span>
              </div>
            );
          })}
        </div>

        {/* Saved Custom Limits */}
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{strings.customVault}</div>
        {progress.customVault.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{strings.emptyVault}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {progress.customVault.map((c) => (
              <div
                key={c.id}
                className="vault-card"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 0 }}
              >
                <div>
                  <strong style={{ fontSize: 12 }}>{c.title}</strong>
                  <div className="math-ltr" style={{ fontSize: 11, color: 'var(--teal)', fontFamily: 'var(--font-mono)' }}>
                    lim({c.var_name}→{c.point_raw}) {c.expr_raw}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button type="button" className="tool-btn teal" style={{ height: 28 }} onClick={() => { onLoadCustom(c); onClose(); }}>
                    <Play size={12} />
                  </button>
                  <button type="button" className="tool-btn red" style={{ height: 28 }} onClick={() => onDeleteCustom(c.id)}>
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
