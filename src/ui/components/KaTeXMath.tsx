import { useEffect, useRef } from 'react';
import katex from 'katex';

interface KaTeXMathProps {
  tex: string;
  displayMode?: boolean;
  className?: string;
  trustInteractive?: boolean;
}

const TRUST_ALLOW = new Set(['\\htmlId', '\\htmlClass', '\\htmlData', '\\htmlStyle']);

export function KaTeXMath({ tex, displayMode = false, className = '', trustInteractive = false }: KaTeXMathProps) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    try {
      katex.render(tex || '', ref.current, {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: trustInteractive
          ? (ctx: { command: string }) => TRUST_ALLOW.has(ctx.command)
          : false,
      });
    } catch {
      ref.current.textContent = tex;
    }
  }, [tex, displayMode, trustInteractive]);

  return <span ref={ref} className={`math-ltr ${className}`} />;
}
