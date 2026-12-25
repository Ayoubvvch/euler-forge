import { useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Scale } from 'lucide-react';
import type { SignStudyInfo } from '../../../core/ast/types';
import { KaTeXMath } from '../../../ui/components/KaTeXMath';
import type { I18nStrings } from '../../../ui/i18n';

interface SignStudyModalProps {
  info: SignStudyInfo;
  strings: I18nStrings;
  onClose: () => void;
  onVerify: (chosenDen: string, chosenFinal: string) => Promise<{ passed: boolean; note: string }>;
}

export function SignStudyModal({ info, strings, onClose, onVerify }: SignStudyModalProps) {
  const [chosenDen, setChosenDen] = useState<string>('');
  const [chosenFinal, setChosenFinal] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ passed: boolean; note: string } | null>(null);

  const sideMode = info.direction; // BOTH | PLUS | MINUS

  async function handleCheck() {
    if (!chosenDen || !chosenFinal) return;
    setSubmitting(true);
    try {
      const res = await onVerify(chosenDen, chosenFinal);
      setResult(res);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} data-testid="sign-study-modal">
      <div className="modal-card" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Scale size={18} color="var(--amber)" />
            {strings.signStudyTitle}
          </div>
          <button type="button" className="ctrl-btn icon-only" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-sec)', lineHeight: 1.55 }}>
          {strings.signStudySubtitle}
        </p>

        {/* Mini Sign Analysis Box */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-strong)',
            borderRadius: 12,
            padding: 12,
            marginBottom: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
            <span className="math-ltr" style={{ color: 'var(--text-sec)' }}>lim (num):</span>
            <span className="math-ltr" style={{ fontWeight: 700, color: info.num_sign === '+' ? 'var(--green)' : 'var(--red)' }}>
              <KaTeXMath tex={info.num_latex} /> &nbsp;→&nbsp; {info.lim_num_plain} ({info.num_sign})
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
            <span className="math-ltr" style={{ color: 'var(--text-sec)' }}>
              den ({info.var_name} → {info.target_str}{sideMode === 'PLUS' ? '⁺' : sideMode === 'MINUS' ? '⁻' : ''}):
            </span>
            <span className="math-ltr" style={{ fontWeight: 700, color: 'var(--amber)' }}>
              <KaTeXMath tex={info.den_latex} /> &nbsp;→&nbsp; 0
            </span>
          </div>
        </div>

        {/* Step 1: Denominator sign */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{strings.chooseDenSign}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {[
              ['0+', <><span className="math-ltr">0⁺</span> ({info.var_name === 'x' ? (strings.dir === 'rtl' ? 'موجب' : '+') : '+'})</>],
              ['0-', <><span className="math-ltr">0⁻</span> ({info.var_name === 'x' ? (strings.dir === 'rtl' ? 'سالب' : '−') : '−'})</>],
              ['split', strings.denSplit],
            ].map(([val, label]) => (
              <button
                key={String(val)}
                type="button"
                data-testid={`sign-den-${String(val)}`}
                className={`ctrl-btn ${chosenDen === val ? 'active' : ''}`}
                style={{ justifyContent: 'center', height: 34, fontSize: 11.5 }}
                onClick={() => {
                  setChosenDen(String(val));
                  setResult(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Step 2: Resulting limit */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{strings.chooseFinalLimit}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {[
              ['+oo', strings.limPosInf],
              ['-oo', strings.limNegInf],
              ['split', strings.limSplit],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                data-testid={`sign-lim-${val}`}
                className={`ctrl-btn ${chosenFinal === val ? 'active' : ''}`}
                style={{ justifyContent: 'center', height: 34, fontSize: 12 }}
                onClick={() => {
                  setChosenFinal(val);
                  setResult(null);
                }}
              >
                <span className={val !== 'split' ? 'math-ltr' : ''}>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {result && (
          <div className={`feedback-strip ${result.passed ? 'ok' : 'trap'}`} style={{ marginBottom: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {result.passed ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              {result.note}
            </span>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="ctrl-btn" onClick={onClose}>
            {strings.cancel}
          </button>
          <button
            type="button"
            className="tool-btn green"
            data-testid="btn-verify-sign-study"
            disabled={!chosenDen || !chosenFinal || submitting}
            onClick={() => void handleCheck()}
          >
            {strings.verifySignBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
