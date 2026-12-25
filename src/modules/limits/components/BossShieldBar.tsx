import { useEffect, useRef } from 'react';
import { Shield, ShieldCheck, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { OracleVerdict, ShieldState } from '../../../core/ast/types';
import { localizeShieldSummary, type I18nStrings } from '../../../ui/i18n';
import type { AppLang } from '../../../core/storage/progressStore';

interface BossShieldBarProps {
  shield: ShieldState | null;
  oracle: OracleVerdict | null;
  guards: string[];
  shatterSeq: number;
  lang: AppLang;
  strings: I18nStrings;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export function BossShieldBar({ shield, oracle, guards, shatterSeq, lang, strings }: BossShieldBarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    if (shatterSeq <= lastSeqRef.current) return;
    lastSeqRef.current = shatterSeq;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width));
    canvas.height = Math.max(1, Math.floor(rect.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const colors = ['#4ade80', '#2dd4bf', '#fbbf24', '#ffffff', '#60a5fa'];
    const particles: Particle[] = [];
    const originX = canvas.width * 0.5;
    const originY = canvas.height * 0.5;
    for (let i = 0; i < 42; i++) {
      const ang = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.3;
      const spd = 2.0 + Math.random() * 5.2;
      particles.push({
        x: originX + (Math.random() - 0.5) * 140,
        y: originY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.8,
        life: 0,
        maxLife: 34 + Math.random() * 24,
        size: 2.5 + Math.random() * 3.8,
        color: colors[i % colors.length],
      });
    }

    let raf = 0;
    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.life += 1;
        if (p.life >= p.maxLife) continue;
        alive = true;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.size);
        ctx.lineTo(p.x + p.size * 0.85, p.y + p.size);
        ctx.lineTo(p.x - p.size * 0.85, p.y + p.size);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (alive) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shatterSeq]);

  const status = shield?.form_status ?? 'info';
  const oracleClass =
    oracle?.status === 'POINTWISE_EXACT'
      ? 'exact'
      : oracle?.status === 'LIMIT_ONLY_EQ'
        ? 'limit'
        : oracle?.status === 'COORD_SUB'
          ? 'coord'
          : 'trap';

  return (
    <div className={`shield-bar ${status}`} data-testid="boss-shield-bar">
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 4 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, zIndex: 5 }}>
        <span className={`shield-badge ${status}`} data-testid="shield-badge">
          {status === 'resolved' ? (
            <ShieldCheck size={14} />
          ) : status === 'indet' ? (
            <Shield size={14} />
          ) : status === 'needs_sign' ? (
            <AlertTriangle size={14} />
          ) : (
            <Sparkles size={14} />
          )}
          <span className="math-ltr">{shield?.label || 'Active'}</span>
        </span>
        <span
          style={{
            fontSize: 12,
            color: 'var(--text-sec)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={localizeShieldSummary(shield?.code, shield?.form_summary || '', lang)}
        >
          {localizeShieldSummary(shield?.code, shield?.form_summary || '', lang)}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, zIndex: 5 }}>
        {guards.slice(-3).map((g) => (
          <span key={g} className="guard-chip math-ltr" title={strings.domainGuards}>
            {g}
          </span>
        ))}
        {oracle && (
          <span
            className={`oracle-pill ${oracleClass} math-ltr`}
            title={oracle.note || oracle.counterexample}
            data-testid="oracle-badge"
          >
            {oracle.status === 'SIGN_TRAP' || oracle.status === 'WRONG_MOVE' || oracle.status === 'ILLEGAL_PARTIAL_LIMIT' ? (
              <AlertTriangle size={12} />
            ) : (
              <CheckCircle2 size={12} />
            )}
            {oracle.badge}
          </span>
        )}
      </div>
    </div>
  );
}
