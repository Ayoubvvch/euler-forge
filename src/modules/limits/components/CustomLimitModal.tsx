import { useEffect, useState } from 'react';
import { X, Bookmark, Play, FlaskConical } from 'lucide-react';
import { casRpc } from '../../../core/cas/bridge';
import { KaTeXMath } from '../../../ui/components/KaTeXMath';
import type { I18nStrings } from '../../../ui/i18n';

interface CustomLimitModalProps {
  strings: I18nStrings;
  onClose: () => void;
  onLoad: (expr_raw: string, var_name: 'x' | 'n', point_raw: string, side: 'both' | 'right' | 'left') => void;
  onSave: (title: string, expr_raw: string, var_name: 'x' | 'n', point_raw: string, side: 'both' | 'right' | 'left') => void;
}

const SYM_KEYS = ['x', 'n', '^2', '^3', 'sqrt(', '^(1/3)', 'sin(', 'cos(', 'tan(', 'ln(', 'exp(', 'abs(', 'pi', '+', '-', '*', '/', '(', ')'];
const TARGET_PRESETS = ['0', '1', '-1', '2', 'pi', '+oo', '-oo'];

export function CustomLimitModal({ strings, onClose, onLoad, onSave }: CustomLimitModalProps) {
  const [title, setTitle] = useState('');
  const [exprRaw, setExprRaw] = useState('(sqrt(x + 3) - 2)/(x - 1)');
  const [varName, setVarName] = useState<'x' | 'n'>('x');
  const [pointRaw, setPointRaw] = useState('1');
  const [side, setSide] = useState<'both' | 'right' | 'left'>('both');
  const [previewTex, setPreviewTex] = useState('');
  const [previewErr, setPreviewErr] = useState('');

  useEffect(() => {
    const trimmed = exprRaw.trim();
    if (!trimmed) {
      setPreviewTex('');
      setPreviewErr('');
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await casRpc<{ ok: boolean; latex?: string }>('parse_expr', {
          raw: trimmed,
          var_name: varName,
        });
        if (cancelled) return;
        const ptTex = pointRaw === '+oo' ? '+\\infty' : pointRaw === '-oo' ? '-\\infty' : pointRaw === 'pi' ? '\\pi' : pointRaw;
        const sideTex = pointRaw.includes('oo') ? '' : side === 'right' ? '^+' : side === 'left' ? '^-' : '';
        setPreviewTex(`\\lim_{${varName} \\to ${ptTex}${sideTex}} ${res.latex || ''}`);
        setPreviewErr('');
      } catch (err) {
        if (cancelled) return;
        setPreviewTex('');
        setPreviewErr(err instanceof Error ? err.message : 'Invalid expression');
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [exprRaw, varName, pointRaw, side]);

  return (
    <div className="modal-backdrop" onClick={onClose} data-testid="custom-limit-modal">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <FlaskConical size={18} color="var(--teal)" />
            {strings.customModalTitle}
          </div>
          <button type="button" className="ctrl-btn icon-only" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sec)', display: 'block', marginBottom: 4 }}>
              {strings.exprPlaceholder}
            </label>
            <input
              type="text"
              autoFocus
              className="field-input math-input"
              value={exprRaw}
              onChange={(e) => setExprRaw(e.target.value)}
              data-testid="custom-expr-input"
            />
            <div className="sym-pad">
              {SYM_KEYS.map((k) => (
                <button key={k} type="button" className="sym-key math-ltr" onClick={() => setExprRaw((v) => `${v}${k}`)}>
                  {k}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1.1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11.5, color: 'var(--text-sec)', display: 'block', marginBottom: 4 }}>
                {strings.variable}
              </label>
              <div style={{ display: 'flex', gap: 5 }}>
                {(['x', 'n'] as const).map((vn) => (
                  <button
                    key={vn}
                    type="button"
                    className={`ctrl-btn ${varName === vn ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => {
                      setVarName(vn);
                      if (vn === 'n') setPointRaw('+oo');
                    }}
                  >
                    {vn}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ fontSize: 11.5, color: 'var(--text-sec)', display: 'block', marginBottom: 4 }}>
                {strings.targetPoint}
              </label>
              <input
                type="text"
                className="field-input math-input"
                style={{ height: 32 }}
                value={pointRaw}
                onChange={(e) => setPointRaw(e.target.value)}
              />
            </div>

            <div>
              <label style={{ fontSize: 11.5, color: 'var(--text-sec)', display: 'block', marginBottom: 4 }}>
                {strings.side}
              </label>
              <select
                className="ctrl-select"
                style={{ width: '100%' }}
                value={side}
                onChange={(e) => setSide(e.target.value as 'both' | 'right' | 'left')}
              >
                <option value="both">{strings.sideBoth}</option>
                <option value="right">{strings.sideRight}</option>
                <option value="left">{strings.sideLeft}</option>
              </select>
            </div>
          </div>

          <div className="sym-pad" style={{ marginTop: 0 }}>
            {TARGET_PRESETS.map((pt) => (
              <button
                key={pt}
                type="button"
                className={`sym-key math-ltr ${pointRaw === pt ? 'active' : ''}`}
                style={pointRaw === pt ? { borderColor: 'var(--teal)', color: 'var(--teal)' } : undefined}
                onClick={() => setPointRaw(pt)}
              >
                {pt}
              </button>
            ))}
          </div>

          <div>
            <span style={{ fontSize: 11.5, color: 'var(--text-sec)', fontWeight: 700 }}>{strings.preview}</span>
            <div className="katex-preview-box">
              {previewTex ? (
                <KaTeXMath tex={previewTex} displayMode />
              ) : (
                <span style={{ fontSize: 12, color: 'var(--red)' }}>{previewErr || '...'}</span>
              )}
            </div>
          </div>

          <input
            type="text"
            className="field-input"
            style={{ height: 34 }}
            placeholder="عنوان اختياري للحفظ / Optional title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="ctrl-btn"
              onClick={() => {
                onSave(title.trim() || exprRaw.trim(), exprRaw.trim(), varName, pointRaw.trim() || '0', side);
              }}
              disabled={!exprRaw.trim()}
            >
              <Bookmark size={13} />
              {strings.saveToVault}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="ctrl-btn" onClick={onClose}>
                {strings.cancel}
              </button>
              <button
                type="button"
                className="tool-btn green"
                disabled={!exprRaw.trim()}
                onClick={() => {
                  onLoad(exprRaw.trim(), varName, pointRaw.trim() || '0', side);
                  onClose();
                }}
              >
                <Play size={13} />
                {strings.loadLimit}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
