import { X, CheckCircle2, AlertTriangle, ShieldAlert, Eye, ShieldCheck } from 'lucide-react';
import type { ProofAuditResult } from '../../../core/ast/types';
import type { I18nStrings } from '../../../ui/i18n';

interface ProofAuditModalProps {
  audit: ProofAuditResult;
  strings: I18nStrings;
  onClose: () => void;
  onFreePeek: () => void;
  onOpenSqueeze?: () => void;
}

export function ProofAuditModal({ audit, strings, onClose, onFreePeek, onOpenSqueeze }: ProofAuditModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose} data-testid="proof-audit-modal">
      <div className="modal-card" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <ShieldAlert size={18} color="var(--amber)" />
            {strings.auditTitle}
          </div>
          <button type="button" className="ctrl-btn icon-only" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-strong)',
            borderRadius: 12,
            padding: '10px 14px',
            marginBottom: 12,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--text-sec)', lineHeight: 1.45 }}>
            {strings.auditBlockedNote}
          </span>
          <strong
            className="math-ltr"
            style={{
              fontSize: 20,
              fontWeight: 900,
              color: audit.score_20 === 20 ? 'var(--green)' : audit.score_20 >= 14 ? 'var(--amber)' : 'var(--red)',
              marginInlineStart: 12,
              whiteSpace: 'nowrap',
            }}
          >
            {audit.score_20} / 20
          </strong>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14 }}>
          {audit.checks.map((c) => (
            <div
              key={c.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: c.passed ? 'rgba(74,222,128,0.08)' : c.required ? 'rgba(248,113,113,0.1)' : 'rgba(251,191,36,0.08)',
                border: `1px solid ${c.passed ? 'rgba(74,222,128,0.32)' : c.required ? 'rgba(248,113,113,0.42)' : 'rgba(251,191,36,0.32)'}`,
              }}
            >
              {c.passed ? (
                <CheckCircle2 size={15} color="var(--green)" style={{ marginTop: 2, flexShrink: 0 }} />
              ) : (
                <AlertTriangle size={15} color={c.required ? 'var(--red)' : 'var(--amber)'} style={{ marginTop: 2, flexShrink: 0 }} />
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 12.5 }}>{c.title}</strong>
                <span style={{ fontSize: 11.5, color: 'var(--text-sec)' }}>{c.detail}</span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <button
            type="button"
            className="ctrl-btn"
            data-testid="btn-free-peek"
            onClick={() => {
              onClose();
              onFreePeek();
            }}
          >
            <Eye size={13} />
            {strings.freePeek}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {audit.needs_squeeze && onOpenSqueeze && (
              <button
                type="button"
                className="tool-btn violet"
                data-testid="btn-open-squeeze-from-audit"
                onClick={() => {
                  onClose();
                  onOpenSqueeze();
                }}
              >
                <ShieldCheck size={13} />
                {strings.openSqueezeBtn}
              </button>
            )}
            <button type="button" className="tool-btn green" onClick={onClose}>
              {strings.continueTraining}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
