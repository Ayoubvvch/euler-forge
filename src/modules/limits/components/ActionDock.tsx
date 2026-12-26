import { useEffect, useMemo, useState } from 'react';
import {
  Scissors,
  Sparkles,
  Play,
  ArrowUpDown,
  Plus,
  X,
  Replace,
  Shuffle,
  Layers,
  Combine,
  Wand2,
} from 'lucide-react';
import { computeDropTargets } from '../../../core/ast/drag';
import { availableNodeActions, findById } from '../../../core/ast/ops';
import type { DragDropTarget, LimitAstState, SandboxOptions } from '../../../core/ast/types';
import { casRpc } from '../../../core/cas/bridge';
import { KaTeXMath } from '../../../ui/components/KaTeXMath';
import type { I18nStrings } from '../../../ui/i18n';

interface ActionDockProps {
  astState: LimitAstState;
  selectedId: string | null;
  pairIds: string[];
  options: SandboxOptions | null;
  busy: boolean;
  strings: I18nStrings;
  onGlobalAction: (action: string, scope: string, optionId: string, payload?: Record<string, unknown>) => void;
  onNodeAction: (nodeId: string, rule: string, arg?: string) => void;
  onSmartMove: (dragId: string, target: DragDropTarget) => void;
  onGroupPair: () => void;
  onCancelPair: () => void;
  onClearSelection: () => void;
  onEvaluate: () => void;
  externalPopover?: { kind: PopoverKind; nodeId?: string } | null;
  onExternalPopoverConsumed?: () => void;
}

export type PopoverKind =
  | null
  | 'factor'
  | 'conj2'
  | 'conjn'
  | 'mul_div'
  | 'add_sub'
  | 'custom_factor'
  | 'subst'
  | 'replace'
  | 'identity';

const QUICK_MATH_CHIPS = ['x', 'x^2', 'x-1', 'x+1', 'sqrt(x)', 'sin(x)', 'cos(x)', 'tan(x)', 'ln(x)', 'exp(x)', '1', '2', '3^n'];

export function ActionDock({
  astState,
  selectedId,
  pairIds,
  options,
  busy,
  strings,
  onGlobalAction,
  onNodeAction,
  onSmartMove,
  onGroupPair,
  onCancelPair,
  onClearSelection,
  onEvaluate,
  externalPopover,
  onExternalPopoverConsumed,
}: ActionDockProps) {
  const [popover, setPopover] = useState<{ kind: PopoverKind; nodeId?: string } | null>(null);
  const [scope, setScope] = useState<'whole' | 'num' | 'den'>('whole');
  const [inputVal, setInputVal] = useState('');
  const [previewTex, setPreviewTex] = useState('');
  const [previewErr, setPreviewErr] = useState('');

  useEffect(() => {
    if (externalPopover && externalPopover.kind) {
      setPopover(externalPopover);
      setInputVal('');
      setPreviewTex('');
      setPreviewErr('');
      onExternalPopoverConsumed?.();
    }
  }, [externalPopover, onExternalPopoverConsumed]);

  // Reset scope if expression no longer has fraction
  useEffect(() => {
    if (!options?.has_fraction && scope !== 'whole') setScope('whole');
  }, [options?.has_fraction, scope]);

  // Debounced live KaTeX preview for custom expression input
  useEffect(() => {
    if (!popover || !inputVal.trim()) {
      setPreviewTex('');
      setPreviewErr('');
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await casRpc<{ ok: boolean; latex?: string; error?: string }>('parse_expr', {
          raw: inputVal.trim(),
          var_name: astState.variable,
        });
        if (cancelled) return;
        if (res.latex) {
          setPreviewTex(res.latex);
          setPreviewErr('');
        }
      } catch (err) {
        if (cancelled) return;
        setPreviewTex('');
        setPreviewErr(err instanceof Error ? err.message : 'Invalid');
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [inputVal, popover, astState.variable]);

  const selectedExpr = useMemo(
    () => (selectedId ? findById(astState.body, selectedId) : null),
    [astState.body, selectedId]
  );

  const nodeActions = useMemo(
    () => (selectedExpr ? availableNodeActions(astState.body, selectedExpr) : []),
    [astState.body, selectedExpr]
  );

  const smartMoves = useMemo(() => {
    if (!selectedId) return [];
    const seen = new Set<string>();
    return computeDropTargets(astState.body, selectedId)
      .filter((t) => {
        const key = `${t.action}|${t.badge}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 6);
  }, [astState.body, selectedId]);

  function openPop(kind: PopoverKind, nodeId?: string) {
    setPopover({ kind, nodeId });
    setInputVal('');
    setPreviewTex('');
    setPreviewErr('');
  }

  function handleNodeClick(act: string) {
    if (!selectedId) return;
    if (act === 'mul_one' || act === 'add_zero' || act === 'custom_factor' || act === 'replace') {
      const pk: PopoverKind =
        act === 'mul_one' ? 'mul_div' : act === 'add_zero' ? 'add_sub' : act === 'custom_factor' ? 'custom_factor' : 'replace';
      openPop(pk, selectedId);
      return;
    }
    onNodeAction(selectedId, act);
  }

  function submitCustomPopover() {
    if (!popover || !inputVal.trim()) return;
    const raw = inputVal.trim();
    if (popover.nodeId) {
      const rule =
        popover.kind === 'mul_div'
          ? 'mul_div'
          : popover.kind === 'add_sub'
            ? 'add_sub'
            : popover.kind === 'custom_factor'
              ? 'custom_factor'
              : 'replace';
      onNodeAction(popover.nodeId, rule, raw);
    } else {
      if (popover.kind === 'mul_div') onGlobalAction('mul_div', scope, 'custom', { expr: raw });
      else if (popover.kind === 'add_sub') onGlobalAction('add_sub', scope, 'custom', { expr: raw });
      else if (popover.kind === 'factor' || popover.kind === 'custom_factor')
        onGlobalAction('factor', scope, 'custom_factor', { custom_factor: raw });
      else if (popover.kind === 'subst') onGlobalAction('custom_subst', 'whole', 'custom', { expr: raw });
    }
    setPopover(null);
  }

  return (
    <div className="action-dock" data-testid="action-dock">
      {/* Pair / Multi-Select Bar */}
      {pairIds.length >= 2 && (
        <div className="dock-row" style={{ background: 'rgba(167,139,250,0.09)', padding: '6px 8px', borderRadius: 10 }}>
          <span className="dock-section-label" style={{ color: 'var(--violet)' }}>
            {pairIds.length}×
          </span>
          <button type="button" className="tool-btn violet" onClick={onGroupPair}>
            <Layers size={13} />
            {strings.groupSelected}
          </button>
          {pairIds.length === 2 && (
            <button type="button" className="tool-btn teal" onClick={onCancelPair}>
              <Scissors size={13} />
              {strings.cancelPair}
            </button>
          )}
          <button type="button" className="tool-btn" onClick={onClearSelection}>
            <X size={13} />
            {strings.clearSelection}
          </button>
        </div>
      )}

      {/* Selected Node Contextual Actions + Smart Drag Shortcuts */}
      {selectedExpr && pairIds.length < 2 && (
        <div className="dock-row">
          <span className="dock-section-label" style={{ color: 'var(--teal)' }}>
            {strings.selectedNodeTitle}:
          </span>
          {smartMoves.map((mv) => (
            <button
              key={`${mv.targetId}-${mv.action}`}
              type="button"
              className={`tool-btn ${mv.action === 'CANCEL' ? 'teal' : mv.action === 'ROOT_EXTRACT' ? 'violet' : 'blue'}`}
              onClick={() => onSmartMove(selectedExpr.id, mv)}
              disabled={busy}
              title={mv.guard || mv.badge}
            >
              <Sparkles size={12} />
              {mv.badge}
            </button>
          ))}
          {nodeActions.slice(0, 10).map((act) => (
            <button
              key={act}
              type="button"
              className="tool-btn"
              onClick={() => handleNodeClick(act)}
              disabled={busy}
            >
              <span className={act === 'mul_one' || act === 'add_zero' ? 'math-ltr' : ''}>
                {strings.nodeActions[act] || act}
              </span>
            </button>
          ))}
          <button type="button" className="tool-btn" onClick={onClearSelection} title={strings.clearSelection}>
            <X size={12} />
          </button>
        </div>
      )}

      {/* Universal God-Mode Sculptor Deck */}
      <div className="dock-row" style={{ alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', flex: 1 }}>
          <button type="button" className="tool-btn blue" disabled={busy} onClick={() => openPop('factor')}>
            {strings.factor} <span className="kbd">F</span>
          </button>
          <button type="button" className="tool-btn blue" disabled={busy} onClick={() => onGlobalAction('dominant', 'whole', '')}>
            <ArrowUpDown size={13} />
            {strings.dominantTerm}
          </button>
          <button
            type="button"
            className="tool-btn teal"
            disabled={busy}
            onClick={() => onGlobalAction('cancel', 'whole', '')}
          >
            <Scissors size={13} />
            {strings.cancelCommon} <span className="kbd">C</span>
          </button>
          <button
            type="button"
            className="tool-btn teal"
            disabled={busy || !(options?.conj2_options?.length)}
            onClick={() => openPop('conj2')}
          >
            {strings.conj2} <span className="kbd">K</span>
          </button>
          {Boolean(options?.conjn_options?.length) && (
            <button type="button" className="tool-btn violet" disabled={busy} onClick={() => openPop('conjn')}>
              {strings.conjN}
            </button>
          )}
          <button type="button" className="tool-btn pink" disabled={busy} onClick={() => onGlobalAction('common_denom', scope, '')}>
            <Combine size={13} />
            {strings.commonDenom}
          </button>
          <button type="button" className="tool-btn" disabled={busy} onClick={() => onGlobalAction('expand', scope, '')}>
            {strings.expand}
          </button>
          <button type="button" className="tool-btn" disabled={busy} onClick={() => openPop('identity')}>
            <Wand2 size={13} />
            {strings.presets}
          </button>
          <button type="button" className="tool-btn teal" disabled={busy} onClick={() => openPop('mul_div')}>
            <span className="math-ltr">{strings.mulDiv}</span> <span className="kbd">M</span>
          </button>
          <button type="button" className="tool-btn amber" disabled={busy} onClick={() => openPop('add_sub')}>
            <span className="math-ltr">{strings.addSub}</span> <span className="kbd">P</span>
          </button>
          <button type="button" className="tool-btn violet" disabled={busy} onClick={() => openPop('subst')}>
            <Shuffle size={12} /> {strings.subst} <span className="kbd">T</span>
          </button>
          <button type="button" className="tool-btn" disabled={busy} onClick={() => onGlobalAction('simplify', 'whole', '')}>
            {strings.simplify}
          </button>
        </div>

        <button
          type="button"
          className="tool-btn green"
          disabled={busy}
          onClick={onEvaluate}
          data-testid="btn-evaluate"
        >
          <Play size={13} />
          {strings.evaluate} <span className="kbd" style={{ color: '#052e16', background: 'rgba(255,255,255,0.45)', borderColor: 'transparent' }}>↵</span>
        </button>
      </div>

      {/* Inline Tool Popover with Live KaTeX Preview */}
      {popover && (
        <div className="modal-backdrop" onClick={() => setPopover(null)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Replace size={17} color="var(--teal)" />
                <span>
                  {popover.kind === 'factor' && strings.factor}
                  {popover.kind === 'conj2' && strings.conj2}
                  {popover.kind === 'conjn' && strings.conjN}
                  {popover.kind === 'mul_div' && strings.mulDiv}
                  {popover.kind === 'add_sub' && strings.addSub}
                  {popover.kind === 'custom_factor' && strings.pullFactor}
                  {popover.kind === 'subst' && strings.subst}
                  {popover.kind === 'replace' && strings.replace}
                  {popover.kind === 'identity' && strings.presets}
                </span>
              </div>
              <button type="button" className="ctrl-btn icon-only" onClick={() => setPopover(null)}>
                <X size={15} />
              </button>
            </div>

            {/* Scope Selector for whole/num/den */}
            {!popover.nodeId && options?.has_fraction && ['factor', 'mul_div', 'add_sub'].includes(popover.kind || '') && (
              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                {(['whole', 'num', 'den'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    className={`ctrl-btn ${scope === sc ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => setScope(sc)}
                  >
                    {sc === 'whole' ? strings.scopeWhole : sc === 'num' ? strings.scopeNum : strings.scopeDen}
                  </button>
                ))}
              </div>
            )}

            {/* Preset lists */}
            {popover.kind === 'factor' && !popover.nodeId && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {(options?.factor_options ?? []).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="vault-card"
                    style={{ textAlign: 'start', marginBottom: 0, fontSize: 12.5, fontWeight: 600 }}
                    onClick={() => {
                      onGlobalAction('factor', scope, opt.id, { factor_srepr: opt.factor_srepr || '' });
                      setPopover(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {popover.kind === 'conj2' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(options?.conj2_options ?? []).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="vault-card"
                    style={{
                      textAlign: 'start',
                      marginBottom: 0,
                      borderColor: opt.is_correct_sign ? 'rgba(45,212,191,0.4)' : 'rgba(248,113,113,0.4)',
                    }}
                    onClick={() => {
                      onGlobalAction('conj_2', opt.scope || scope, opt.id);
                      setPopover(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {popover.kind === 'conjn' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(options?.conjn_options ?? []).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="vault-card"
                    style={{ textAlign: 'start', marginBottom: 0 }}
                    onClick={() => {
                      onGlobalAction('conj_n', opt.scope || scope, opt.id);
                      setPopover(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {popover.kind === 'subst' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {(options?.subst_options ?? []).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="vault-card"
                    style={{ textAlign: 'start', marginBottom: 0 }}
                    onClick={() => {
                      onGlobalAction('subst', 'whole', opt.id);
                      setPopover(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {popover.kind === 'identity' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(options?.identity_options ?? []).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="vault-card"
                    style={{ textAlign: 'start', marginBottom: 0 }}
                    onClick={() => {
                      onGlobalAction('identity', 'whole', opt.id);
                      setPopover(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Custom expression input with live KaTeX preview */}
            {['factor', 'mul_div', 'add_sub', 'custom_factor', 'subst', 'replace'].includes(popover.kind || '') && (
              <div style={{ marginTop: 6 }}>
                <label style={{ fontSize: 11.5, color: 'var(--text-sec)', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {strings.customExpr}
                </label>
                <input
                  type="text"
                  autoFocus
                  className="field-input math-input"
                  value={inputVal}
                  placeholder={popover.kind === 'subst' ? 't = ... e.g. sqrt(x) or 1/x' : 'e.g. sqrt(x)+1, 3*x, sin(x), 1'}
                  onChange={(e) => setInputVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitCustomPopover();
                    if (e.key === 'Escape') setPopover(null);
                  }}
                />
                <div className="sym-pad">
                  {QUICK_MATH_CHIPS.map((c) => (
                    <button key={c} type="button" className="sym-key math-ltr" onClick={() => setInputVal((v) => `${v}${c}`)}>
                      {c}
                    </button>
                  ))}
                </div>
                {(previewTex || previewErr) && (
                  <div className="katex-preview-box">
                    {previewTex ? <KaTeXMath tex={previewTex} /> : <span style={{ color: 'var(--red)', fontSize: 12 }}>{previewErr}</span>}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  <button type="button" className="ctrl-btn" onClick={() => setPopover(null)}>
                    {strings.cancel}
                  </button>
                  <button type="button" className="tool-btn green" disabled={!inputVal.trim()} onClick={submitCustomPopover}>
                    {strings.apply}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
