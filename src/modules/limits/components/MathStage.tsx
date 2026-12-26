import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { ZoomIn, ZoomOut, Maximize2, Move, Trophy, GitBranch, ArrowRight } from 'lucide-react';
import { computeDropTargets } from '../../../core/ast/drag';
import { limitStateToInteractiveKaTeX, toCleanKaTeX } from '../../../core/ast/katex';
import { availableNodeActions, breadcrumbsTo, findById } from '../../../core/ast/ops';
import type { DragDropTarget, LimitAstState, NodeProbe } from '../../../core/ast/types';
import { KaTeXMath } from '../../../ui/components/KaTeXMath';
import type { I18nStrings } from '../../../ui/i18n';

interface HitBox {
  id: string;
  returnId: string;
  depth: number;
  isLeaf: boolean;
  l: number;
  t: number;
  r: number;
  b: number;
  area: number;
}

interface MathStageProps {
  astState: LimitAstState;
  selectedId: string | null;
  pairIds: string[];
  xrayEnabled: boolean;
  probes: Record<string, NodeProbe>;
  solvedValue: string | null;
  solvedScore20?: number | null;
  solvedRanked?: boolean;
  slashEvent: { seq: number; idA: string; idB: string } | null;
  strings: I18nStrings;
  onSelectNode: (id: string | null, multi: boolean) => void;
  onApplyDragMove: (dragId: string, target: DragDropTarget) => void;
  onContextAction: (nodeId: string, rule: string) => void;
  onNextBoss: () => void;
  onForkAnotherWay: () => void;
}

const TRUST_ALLOW = new Set(['\\htmlId', '\\htmlClass', '\\htmlData', '\\htmlStyle']);

export function MathStage({
  astState,
  selectedId,
  pairIds,
  xrayEnabled,
  probes,
  solvedValue,
  solvedScore20 = null,
  solvedRanked = true,
  slashEvent,
  strings,
  onSelectNode,
  onApplyDragMove,
  onContextAction,
  onNextBoss,
  onForkAnotherWay,
}: MathStageProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mathWrapRef = useRef<HTMLDivElement | null>(null);
  const mathHostRef = useRef<HTMLDivElement | null>(null);
  const hitIndexRef = useRef<HitBox[]>([]);
  const lastSlashSeq = useRef(0);

  const [zoom, setZoom] = useState(1.0);
  const [slashLines, setSlashLines] = useState<Array<{ x1: number; y1: number; x2: number; y2: number; key: string }>>([]);

  // Hover X-Ray state
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; probe: NodeProbe } | null>(null);

  // Active mouse drag state
  const [dragState, setDragState] = useState<{
    dragId: string;
    dragTex: string;
    x: number;
    y: number;
    targets: DragDropTarget[];
    hoveredTarget: DragDropTarget | null;
  } | null>(null);

  const dragOriginRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    multi: boolean;
    started: boolean;
    targets: DragDropTarget[];
    dragTex: string;
    hoveredTarget: DragDropTarget | null;
  } | null>(null);

  // Right-click context menu
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; nodeId: string; actions: string[] } | null>(null);

  const interactiveTex = useMemo(() => limitStateToInteractiveKaTeX(astState), [astState]);
  const breadcrumbs = useMemo(
    () => (selectedId ? breadcrumbsTo(astState.body, selectedId) : []),
    [astState.body, selectedId]
  );

  // Render interactive KaTeX into mathHostRef
  useLayoutEffect(() => {
    const host = mathHostRef.current;
    if (!host) return;
    try {
      katex.render(interactiveTex, host, {
        displayMode: true,
        throwOnError: false,
        strict: false,
        trust: (ctx: { command: string }) => TRUST_ALLOW.has(ctx.command),
      });
    } catch {
      host.textContent = interactiveTex;
    }
    rebuildHitIndex();
  }, [interactiveTex, zoom]);

  // Rebuild hit index on resize and viewport scroll (not on every pointermove)
  useEffect(() => {
    const vp = viewportRef.current;
    const onResize = () => rebuildHitIndex();
    window.addEventListener('resize', onResize);
    vp?.addEventListener('scroll', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      vp?.removeEventListener('scroll', onResize);
    };
  }, []);

  // Apply selection & drag highlight classes directly to KaTeX DOM nodes
  useEffect(() => {
    const host = mathHostRef.current;
    if (!host) return;
    host.querySelectorAll('.selected, .pair-selected, .drag-source, .drop-target, .cancel-target, .hovered').forEach((el) => {
      el.classList.remove('selected', 'pair-selected', 'drag-source', 'drop-target', 'cancel-target', 'hovered');
    });
    if (selectedId) {
      host.querySelector(`#${CSS.escape(selectedId)}`)?.classList.add('selected');
    }
    for (const pid of pairIds) {
      host.querySelector(`#${CSS.escape(pid)}`)?.classList.add('pair-selected');
    }
    if (dragState) {
      host.querySelector(`#${CSS.escape(dragState.dragId)}`)?.classList.add('drag-source');
      for (const t of dragState.targets) {
        const el = host.querySelector(`#${CSS.escape(t.targetId)}`);
        if (!el) continue;
        el.classList.add('drop-target');
        if (t.action === 'CANCEL') el.classList.add('cancel-target');
        if (dragState.hoveredTarget?.targetId === t.targetId) el.classList.add('hovered');
      }
    }
  }, [selectedId, pairIds, dragState, interactiveTex]);

  // Animated SVG slash draw on cancel
  useEffect(() => {
    if (!slashEvent || slashEvent.seq <= lastSlashSeq.current) return;
    lastSlashSeq.current = slashEvent.seq;
    const host = mathHostRef.current;
    const wrap = mathWrapRef.current;
    if (!host || !wrap) return;
    const wRect = wrap.getBoundingClientRect();
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number; key: string }> = [];
    for (const id of [slashEvent.idA, slashEvent.idB]) {
      const el = host.querySelector(`#${CSS.escape(id)}`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      lines.push({
        x1: (r.left - wRect.left) / zoom - 4,
        y1: (r.bottom - wRect.top) / zoom + 3,
        x2: (r.right - wRect.left) / zoom + 4,
        y2: (r.top - wRect.top) / zoom - 3,
        key: `${slashEvent.seq}_${id}`,
      });
    }
    if (lines.length > 0) {
      setSlashLines(lines);
      const timer = setTimeout(() => setSlashLines([]), 420);
      return () => clearTimeout(timer);
    }
  }, [slashEvent, zoom]);

  // Close context menu on any outside click
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [ctxMenu]);

  function rebuildHitIndex() {
    const host = mathHostRef.current;
    if (!host) {
      hitIndexRef.current = [];
      return;
    }
    const index: HitBox[] = [];
    const els = host.querySelectorAll('[id]');
    els.forEach((el) => {
      const id = el.id;
      if (!id || id.startsWith('op_')) return;
      const isHead = id.startsWith('hd_');
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const targetAttr = el.getAttribute('data-target') || el.querySelector('[data-target]')?.getAttribute('data-target') || '';
      const depthRaw = el.getAttribute('data-depth') || el.querySelector('[data-depth]')?.getAttribute('data-depth') || '0';
      const leafAttr = el.getAttribute('data-leaf') || el.querySelector('[data-leaf]')?.getAttribute('data-leaf') || '0';
      index.push({
        id,
        returnId: targetAttr || (isHead ? id.slice(3) : id),
        depth: parseInt(depthRaw, 10) || 0,
        isLeaf: isHead || leafAttr === '1',
        l: r.left,
        t: r.top,
        r: r.right,
        b: r.bottom,
        area: r.width * r.height,
      });
    });

    // Virtual hit zones for fraction bars (.frac-line)
    host.querySelectorAll('.mfrac').forEach((mf) => {
      const line = mf.querySelector('.frac-line');
      if (!line) return;
      let p: HTMLElement | null = mf.parentElement;
      while (p && p !== host) {
        if (p.id && !p.id.startsWith('op_') && !p.id.startsWith('hd_')) break;
        p = p.parentElement;
      }
      if (!p || !p.id) return;
      const lr = line.getBoundingClientRect();
      if (lr.width === 0) return;
      index.push({
        id: p.id,
        returnId: p.id,
        depth: 150,
        isLeaf: true,
        l: lr.left - 2,
        t: lr.top - 10,
        r: lr.right + 2,
        b: lr.bottom + 10,
        area: lr.width * 20,
      });
    });

    hitIndexRef.current = index;
  }

  function hitTestClient(clientX: number, clientY: number, filterIds?: Set<string>, forceRebuild = false): string | null {
    if (forceRebuild || hitIndexRef.current.length === 0) {
      rebuildHitIndex();
    }
    let best: HitBox | null = null;
    for (const box of hitIndexRef.current) {
      if (filterIds && !filterIds.has(box.returnId)) continue;
      if (clientX < box.l - 4 || clientX > box.r + 4 || clientY < box.t - 4 || clientY > box.b + 4) continue;
      if (!best) {
        best = box;
        continue;
      }
      if (box.isLeaf !== best.isLeaf && box.isLeaf) {
        best = box;
      } else if (box.isLeaf === best.isLeaf) {
        if (box.depth > best.depth || (box.depth === best.depth && box.area < best.area)) {
          best = box;
        }
      }
    }
    return best ? best.returnId : null;
  }

  function pickPreferredTarget(targets: DragDropTarget[], targetId: string | null): DragDropTarget | null {
    if (!targetId) return null;
    const matches = targets.filter((t) => t.targetId === targetId);
    if (matches.length === 0) return null;
    const order = ['CANCEL', 'ROOT_EXTRACT', 'MERGE_FRAC', 'SPLIT_FRAC', 'DISTRIBUTE', 'FACTOR', 'FORCED_FACTOR', 'COMMUTE'];
    matches.sort((a, b) => order.indexOf(a.action) - order.indexOf(b.action));
    return matches[0];
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    setCtxMenu(null);
    const hitId = hitTestClient(e.clientX, e.clientY, undefined, true);
    if (!hitId) {
      onSelectNode(null, false);
      return;
    }
    const expr = findById(astState.body, hitId);
    if (!expr) return;
    const targets = computeDropTargets(astState.body, hitId);
    dragOriginRef.current = {
      id: hitId,
      startX: e.clientX,
      startY: e.clientY,
      multi: e.ctrlKey || e.metaKey || e.shiftKey,
      started: false,
      targets,
      dragTex: toCleanKaTeX(expr),
      hoveredTarget: null,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const orig = dragOriginRef.current;
    if (orig) {
      const dist = Math.hypot(e.clientX - orig.startX, e.clientY - orig.startY);
      if (!orig.started && dist > 6 && orig.targets.length > 0) {
        orig.started = true;
        setHoverInfo(null);
      }
      if (orig.started) {
        const targetIdSet = new Set(orig.targets.map((t) => t.targetId));
        const hovId = hitTestClient(e.clientX, e.clientY, targetIdSet);
        const hoveredTarget = pickPreferredTarget(orig.targets, hovId);
        orig.hoveredTarget = hoveredTarget;
        setDragState({
          dragId: orig.id,
          dragTex: orig.dragTex,
          x: e.clientX,
          y: e.clientY,
          targets: orig.targets,
          hoveredTarget,
        });
      }
      return;
    }

    // Hover X-Ray
    if (xrayEnabled) {
      const hitId = hitTestClient(e.clientX, e.clientY);
      if (hitId && probes[hitId]) {
        setHoverInfo({ x: e.clientX + 14, y: e.clientY - 26, probe: probes[hitId] });
      } else {
        setHoverInfo(null);
      }
    } else if (hoverInfo) {
      setHoverInfo(null);
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const orig = dragOriginRef.current;
    dragOriginRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    if (!orig) return;
    if (orig.started) {
      const chosen = orig.hoveredTarget;
      setDragState(null);
      if (chosen) {
        onApplyDragMove(orig.id, chosen);
      }
      return;
    }
    setDragState(null);
    onSelectNode(orig.id, orig.multi);
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    dragOriginRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    setDragState(null);
    setHoverInfo(null);
  }

  function handleContextMenu(e: React.MouseEvent<HTMLDivElement>) {
    e.preventDefault();
    const hitId = hitTestClient(e.clientX, e.clientY);
    if (!hitId) return;
    const node = findById(astState.body, hitId);
    if (!node) return;
    onSelectNode(hitId, false);
    const acts = availableNodeActions(astState.body, node);
    setCtxMenu({ x: Math.min(window.innerWidth - 210, e.clientX), y: Math.min(window.innerHeight - 320, e.clientY), nodeId: hitId, actions: acts });
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.max(0.55, Math.min(2.0, Math.round((z + delta) * 100) / 100)));
  }

  return (
    <div className="stage-card" data-testid="math-stage">
      <div className="stage-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Move size={13} color="var(--teal)" />
          <span>{strings.hintDrag}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="ctrl-btn icon-only"
            style={{ width: 26, height: 26 }}
            onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.1).toFixed(2)))}
            title="Zoom Out"
          >
            <ZoomOut size={13} />
          </button>
          <span style={{ fontSize: 11, minWidth: 38, textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="ctrl-btn icon-only"
            style={{ width: 26, height: 26 }}
            onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.1).toFixed(2)))}
            title="Zoom In"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="ctrl-btn icon-only"
            style={{ width: 26, height: 26 }}
            onClick={() => setZoom(1.0)}
            title="Fit 100%"
          >
            <Maximize2 size={12} />
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="stage-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          setHoverInfo(null);
        }}
        onContextMenu={handleContextMenu}
        onWheel={handleWheel}
      >
        <div className="stage-canvas-grid" />
        <div
          ref={mathWrapRef}
          className="stage-math-wrap math-ltr"
          style={{ transform: `scale(${zoom})` }}
        >
          <div ref={mathHostRef} data-testid="interactive-katex-host" />
          {slashLines.length > 0 && (
            <svg className="slash-overlay" width="100%" height="100%">
              {slashLines.map((ln) => (
                <line
                  key={ln.key}
                  x1={ln.x1}
                  y1={ln.y1}
                  x2={ln.x2}
                  y2={ln.y2}
                  stroke="#4ade80"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  className="slash-line"
                />
              ))}
            </svg>
          )}
        </div>

        {solvedValue && (
          <div
            className="victory-banner"
            data-testid="victory-banner"
            style={!solvedRanked ? { borderColor: 'var(--blue)', background: 'rgba(11,17,30,0.95)', boxShadow: '0 12px 36px rgba(96,165,250,0.22)' } : undefined}
          >
            <Trophy size={22} color={solvedRanked ? 'var(--green)' : 'var(--blue)'} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: solvedRanked ? 'var(--green)' : 'var(--blue)' }}>
                {solvedRanked ? strings.shatteredTitle : strings.peekBannerTitle}
                {solvedRanked && solvedScore20 !== null ? (
                  <span className="math-ltr" style={{ marginInlineStart: 8, color: solvedScore20 === 20 ? 'var(--amber)' : 'var(--teal)' }}>
                    ({solvedScore20}/20)
                  </span>
                ) : null}
              </span>
              <span className="math-ltr" style={{ fontSize: 14, color: '#fff' }}>
                <KaTeXMath tex={`\\ell = ${solvedValue}`} />
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="tool-btn" onClick={onForkAnotherWay}>
                <GitBranch size={13} />
                {strings.tryAnotherWay}
              </button>
              <button type="button" className="tool-btn green" onClick={onNextBoss}>
                {strings.nextBoss}
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Breadcrumbs Escalator */}
      <div className="breadcrumb-bar" data-testid="breadcrumb-bar">
        {breadcrumbs.length === 0 ? (
          <span className="math-ltr" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            AST: {astState.variable} → {toCleanKaTeX(astState.target)} ({strings.dragTip})
          </span>
        ) : (
          breadcrumbs.map((bc, idx) => (
            <span key={bc.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {idx > 0 && <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>›</span>}
              <button
                type="button"
                className={`bc-chip ${bc.id === selectedId ? 'active' : ''}`}
                onClick={() => onSelectNode(bc.id, false)}
              >
                {bc.label}
              </button>
            </span>
          ))
        )}
      </div>

      {/* Hover X-Ray Floating Pill */}
      {hoverInfo && xrayEnabled && !dragState && (
        <div
          className={`xray-tooltip ${hoverInfo.probe.kind}`}
          style={{ left: hoverInfo.x, top: hoverInfo.y }}
          data-testid="xray-tooltip"
        >
          {hoverInfo.probe.text}
        </div>
      )}

      {/* Drag Ghost & Preview */}
      {dragState && (
        <>
          <div className="drag-ghost math-ltr" style={{ left: dragState.x, top: dragState.y }}>
            <KaTeXMath tex={dragState.dragTex} />
          </div>
          {dragState.hoveredTarget && (
            <div className="drag-preview-pill math-ltr" style={{ left: dragState.x, top: dragState.y }}>
              <span>{dragState.hoveredTarget.badge}</span>
              <KaTeXMath tex={dragState.hoveredTarget.previewLatex} />
            </div>
          )}
        </>
      )}

      {/* Right-Click Context Menu */}
      {ctxMenu && (
        <div className="ctx-menu" style={{ left: ctxMenu.x, top: ctxMenu.y }} onClick={(e) => e.stopPropagation()}>
          {ctxMenu.actions.map((act) => (
            <button
              key={act}
              type="button"
              className="ctx-item"
              onClick={() => {
                setCtxMenu(null);
                onContextAction(ctxMenu.nodeId, act);
              }}
            >
              <span>{strings.nodeActions[act] || act}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
