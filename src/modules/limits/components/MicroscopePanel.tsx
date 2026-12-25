import { useEffect, useRef, useState } from 'react';
import { LineChart, ShieldCheck, Lightbulb, Eye, EyeOff, BookOpen } from 'lucide-react';
import type { MicroscopeData, SessionMeta } from '../../../core/ast/types';
import { KaTeXMath } from '../../../ui/components/KaTeXMath';
import type { I18nStrings } from '../../../ui/i18n';
import { WATANIYAT_BANK, type WataniyatBossItem } from '../wataniyatBank';

interface SqueezeResult {
  valid_inequality: boolean;
  shattered: boolean;
  lim_lower: string;
  lim_upper: string;
  limit_value: string;
  note: string;
}

interface RevealData {
  answer_latex: string;
  trap_alert: string;
  expected_tools: string[];
  steps: Array<{ title: string; explanation: string; latex: string }>;
}

interface MicroscopePanelProps {
  data: MicroscopeData | null;
  varName: string;
  meta: SessionMeta | null;
  lang: 'ar' | 'en' | 'fr';
  strings: I18nStrings;
  lowerRaw: string;
  upperRaw: string;
  squeezeResult: SqueezeResult | null;
  revealData: RevealData | null;
  onChangeLower: (v: string) => void;
  onChangeUpper: (v: string) => void;
  onVerifySqueeze: () => void;
  onLoadVaultItem: (item: WataniyatBossItem) => void;
  onRequestReveal: () => void;
  activeTab: 'graph' | 'squeeze' | 'vault';
  onTabChange: (t: 'graph' | 'squeeze' | 'vault') => void;
}

function renderHintText(raw: unknown, lang: 'ar' | 'en' | 'fr') {
  const txt =
    typeof raw === 'string'
      ? raw
      : raw && typeof raw === 'object'
        ? String((raw as Record<string, unknown>)[lang] || (raw as Record<string, unknown>).ar || (raw as Record<string, unknown>).fr || (raw as Record<string, unknown>).en || '')
        : String(raw ?? '');
  const parts = txt.split(/(\$[^$]+\$)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      return <KaTeXMath key={idx} tex={part.slice(1, -1)} />;
    }
    return <span key={idx}>{part}</span>;
  });
}

export function MicroscopePanel({
  data,
  varName,
  meta,
  lang,
  strings,
  lowerRaw,
  upperRaw,
  squeezeResult,
  revealData,
  onChangeLower,
  onChangeUpper,
  onVerifySqueeze,
  onLoadVaultItem,
  onRequestReveal,
  activeTab,
  onTabChange,
}: MicroscopePanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showProof, setShowProof] = useState(false);

  // Reset proof visibility when problem changes
  useEffect(() => {
    setShowProof(false);
  }, [meta?.seed]);

  // Draw crisp Canvas2D plot
  useEffect(() => {
    if (activeTab !== 'graph' && activeTab !== 'squeeze') return;
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = 294;
    const h = 195;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const { x_min, x_max, y_min, y_max, x0_marker, limit_y, points, is_discrete } = data.plot;
    const sx = (x: number) => 28 + ((x - x_min) / Math.max(1e-9, x_max - x_min)) * (w - 38);
    const sy = (y: number) => h - 22 - ((y - y_min) / Math.max(1e-9, y_max - y_min)) * (h - 34);

    // Grid lines
    ctx.strokeStyle = 'rgba(148,163,184,0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gy = 12 + ((h - 34) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(28, gy);
      ctx.lineTo(w - 10, gy);
      ctx.stroke();
    }

    // Main axes if inside viewport
    ctx.strokeStyle = 'rgba(148,163,184,0.38)';
    ctx.lineWidth = 1.2;
    if (y_min <= 0 && y_max >= 0) {
      const y0 = sy(0);
      ctx.beginPath();
      ctx.moveTo(28, y0);
      ctx.lineTo(w - 10, y0);
      ctx.stroke();
    }
    if (x_min <= 0 && x_max >= 0) {
      const x0 = sx(0);
      ctx.beginPath();
      ctx.moveTo(x0, 12);
      ctx.lineTo(x0, h - 22);
      ctx.stroke();
    }

    // Vertical marker at x0
    if (x0_marker !== null && x0_marker >= x_min && x0_marker <= x_max) {
      const mx = sx(x0_marker);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(251,191,36,0.55)';
      ctx.beginPath();
      ctx.moveTo(mx, 12);
      ctx.lineTo(mx, h - 22);
      ctx.stroke();
      ctx.restore();
    }

    // Horizontal limit line
    if (limit_y !== null && limit_y >= y_min && limit_y <= y_max) {
      const ly = sy(limit_y);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(74,222,128,0.5)';
      ctx.beginPath();
      ctx.moveTo(28, ly);
      ctx.lineTo(w - 10, ly);
      ctx.stroke();
      ctx.restore();
    }

    const drawSeries = (key: 'orig' | 'curr' | 'low' | 'high', color: string, width: number, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      if (dashed) ctx.setLineDash([4, 3]);

      if (is_discrete) {
        for (const pt of points) {
          const v = pt[key];
          if (v === null || v < y_min - 2 || v > y_max + 2) continue;
          ctx.beginPath();
          ctx.arc(sx(pt.x), sy(v), 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        let penDown = false;
        let prevY: number | null = null;
        for (const pt of points) {
          const v = pt[key];
          if (v === null || v < y_min - (y_max - y_min) * 0.4 || v > y_max + (y_max - y_min) * 0.4) {
            penDown = false;
            prevY = null;
            continue;
          }
          const py = sy(v);
          if (prevY !== null && Math.abs(py - prevY) > h * 0.65) {
            penDown = false;
          }
          if (!penDown) {
            ctx.moveTo(sx(pt.x), py);
            penDown = true;
          } else {
            ctx.lineTo(sx(pt.x), py);
          }
          prevY = py;
        }
        ctx.stroke();
      }
      ctx.restore();
    };

    drawSeries('low', '#a78bfa', 1.6, true);
    drawSeries('high', '#a78bfa', 1.6, true);
    drawSeries('orig', 'rgba(45,212,191,0.75)', 2.0, false);
    drawSeries('curr', '#fbbf24', 1.6, true);

    // Axis ticks labels (always LTR so minus signs never flip!)
    ctx.direction = 'ltr';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(x_min.toFixed(1), 28, h - 7);
    ctx.textAlign = 'right';
    ctx.fillText(x_max.toFixed(1), w - 10, h - 7);
    ctx.textAlign = 'right';
    ctx.fillText(y_max.toFixed(1), 25, 18);
    ctx.fillText(y_min.toFixed(1), 25, h - 22);
  }, [data, activeTab]);

  return (
    <aside className="panel-card" data-testid="microscope-panel">
      <div className="panel-header">
        <span className="panel-title">
          <LineChart size={14} color="var(--teal)" />
          {strings.microscope}
        </span>
      </div>

      <div className="tab-strip">
        <button type="button" className={`tab-btn ${activeTab === 'graph' ? 'active' : ''}`} onClick={() => onTabChange('graph')}>
          {strings.tableAndGraph}
        </button>
        <button type="button" className={`tab-btn ${activeTab === 'squeeze' ? 'active' : ''}`} onClick={() => onTabChange('squeeze')} data-testid="tab-squeeze">
          {strings.squeezeTab}
        </button>
        <button type="button" className={`tab-btn ${activeTab === 'vault' ? 'active' : ''}`} onClick={() => onTabChange('vault')} data-testid="tab-vault">
          {strings.vaultAndHints}
        </button>
      </div>

      <div className="panel-body">
        {activeTab === 'graph' && (
          <>
            <div className="plot-canvas-box math-ltr" dir="ltr">
              <canvas ref={canvasRef} dir="ltr" style={{ width: '100%', height: 195, display: 'block' }} />
              <div style={{ display: 'flex', justifyContent: 'space-around', fontSize: 10, color: 'var(--text-sec)', marginTop: 4 }}>
                <span style={{ color: 'var(--teal)' }}>━ f₀</span>
                <span style={{ color: 'var(--amber)' }}>┄ fₖ</span>
                <span style={{ color: 'var(--violet)' }}>┄ g, h</span>
              </div>
            </div>

            <table className="approach-table">
              <thead>
                <tr>
                  <th>{varName}</th>
                  <th>f₀</th>
                  <th>fₖ</th>
                  <th>≈</th>
                </tr>
              </thead>
              <tbody>
                {(data?.table ?? []).map((row, idx) => (
                  <tr key={idx}>
                    <td style={{ color: 'var(--text-sec)' }}>{row.x}</td>
                    <td style={{ color: 'var(--teal)' }}>{row.orig}</td>
                    <td style={{ color: 'var(--amber)' }}>{row.curr}</td>
                    <td style={{ color: row.match ? 'var(--green)' : 'var(--red)' }}>{row.match ? '✓' : '≠'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {activeTab === 'squeeze' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--violet)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={14} />
              {strings.squeezeTitle}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-sec)', lineHeight: 1.5 }}>{strings.squeezeSubtitle}</div>

            <div>
              <label style={{ fontSize: 11, color: 'var(--text-sec)', display: 'block', marginBottom: 4 }}>
                {strings.lowerBound}
              </label>
              <input
                type="text"
                className="field-input math-input"
                value={lowerRaw}
                placeholder={`e.g. -1/${varName} or -abs(${varName})`}
                onChange={(e) => onChangeLower(e.target.value)}
              />
            </div>

            <div>
              <label style={{ fontSize: 11, color: 'var(--text-sec)', display: 'block', marginBottom: 4 }}>
                {strings.upperBound}
              </label>
              <input
                type="text"
                className="field-input math-input"
                value={upperRaw}
                placeholder={`e.g. 1/${varName} or abs(${varName})`}
                onChange={(e) => onChangeUpper(e.target.value)}
              />
            </div>

            <button type="button" className="tool-btn violet" style={{ justifyContent: 'center' }} onClick={onVerifySqueeze}>
              <ShieldCheck size={14} />
              {strings.verifySqueeze}
            </button>

            {squeezeResult && (
              <div
                className={`feedback-strip ${squeezeResult.shattered ? 'ok' : squeezeResult.valid_inequality ? 'warn' : 'trap'}`}
                style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
              >
                <strong style={{ fontSize: 11.5 }}>
                  lim g = {squeezeResult.lim_lower} | lim h = {squeezeResult.lim_upper}
                </strong>
                <span style={{ fontSize: 11 }}>{squeezeResult.note}</span>
              </div>
            )}

            <div className="plot-canvas-box math-ltr" dir="ltr" style={{ marginTop: 4 }}>
              <canvas ref={canvasRef} dir="ltr" style={{ width: '100%', height: 185, display: 'block' }} />
            </div>
          </div>
        )}

        {activeTab === 'vault' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Non-Spoiler Hints */}
            {meta && meta.strategy_hints.length > 0 && (
              <div style={{ background: 'rgba(251,191,36,0.07)', border: '1px solid rgba(251,191,36,0.28)', borderRadius: 12, padding: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--amber)', display: 'flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                  <Lightbulb size={13} />
                  {strings.hintsTitle}
                </div>
                {meta.strategy_hints.map((h, i) => (
                  <div key={i} style={{ fontSize: 11.5, color: '#fef3c7', marginBottom: 4, lineHeight: 1.65 }}>
                    • {renderHintText(h, lang)}
                  </div>
                ))}
              </div>
            )}

            {/* Opt-In Proof Reveal */}
            <button
              type="button"
              className="ctrl-btn"
              style={{ justifyContent: 'center' }}
              onClick={() => {
                if (!showProof) {
                  setShowProof(true);
                  onRequestReveal();
                } else {
                  setShowProof(false);
                }
              }}
            >
              {showProof ? <EyeOff size={13} /> : <Eye size={13} />}
              {showProof ? strings.hideProof : strings.revealProof}
            </button>

            {showProof && revealData && (
              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {revealData.trap_alert && (
                  <div style={{ fontSize: 11, color: 'var(--red)', fontWeight: 700 }}>⚠ {revealData.trap_alert}</div>
                )}
                {revealData.steps.map((s, i) => (
                  <div key={i} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)', paddingBottom: 6 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--teal)' }}>{s.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-sec)', margin: '2px 0' }}>{s.explanation}</div>
                    {s.latex && (
                      <div className="math-ltr" style={{ overflowX: 'auto', paddingTop: 2 }}>
                        <KaTeXMath tex={s.latex} />
                      </div>
                    )}
                  </div>
                ))}
                <div className="math-ltr" style={{ color: 'var(--green)', fontWeight: 700, textAlign: 'center' }}>
                  <KaTeXMath tex={`\\ell = ${revealData.answer_latex}`} />
                </div>
              </div>
            )}

            {/* 20 Curated Wataniyat Boss Vault */}
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--teal)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
              <BookOpen size={13} />
              {strings.vaultTitle}
            </div>
            {WATANIYAT_BANK.map((item) => (
              <div key={item.id} className="vault-card" onClick={() => onLoadVaultItem(item)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 12 }}>{lang === 'ar' ? item.titleAr : item.titleEn}</strong>
                  <span style={{ fontSize: 10, color: item.difficulty === 3 ? 'var(--red)' : item.difficulty === 2 ? 'var(--amber)' : 'var(--green)', fontWeight: 800 }}>
                    L{item.difficulty}
                  </span>
                </div>
                <div className="math-ltr" style={{ fontSize: 11, color: 'var(--teal)', fontFamily: 'var(--font-mono)', margin: '3px 0' }}>
                  lim({item.var_name}→{item.point_raw}) {item.expr_raw}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                  {lang === 'ar' ? item.trapNoteAr : item.trapNoteEn}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
