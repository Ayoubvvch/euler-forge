import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Trophy,
  GitBranch,
  ArrowRight,
  ChevronUp,
  ChevronDown,
  Pencil,
  Layers,
  Check,
  X,
  ShieldCheck,
  Sparkles,
  FlaskConical,
  Target,
  Send,
  Scissors,
} from 'lucide-react';
import { computeDropTargets } from '../../../core/ast/drag';
import { limitStateToInteractiveKaTeX, toCleanKaTeX, toPlainText } from '../../../core/ast/katex';
import {
  availableNodeActions,
  breadcrumbsTo,
  expandSelectionId,
  findById,
  humanNodeRole,
  selectExpressionRange,
  shrinkSelectionId,
  smartDefaultSelection,
} from '../../../core/ast/ops';
import type { DragDropTarget, LimitAstState, NodeProbe, ShieldState } from '../../../core/ast/types';
import { casRpc } from '../../../core/cas/bridge';
import type { AppLang } from '../../../core/storage/progressStore';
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

interface TargetOverlayTag {
  key: string;
  targetId: string;
  badge: string;
  action: string;
  x: number;
  y: number;
}

type TrayHoverItem =
  | { kind: 'ast'; target: DragDropTarget }
  | { kind: 'mul_div'; rawExpr: string; label: string }
  | { kind: 'add_sub'; rawExpr: string; label: string };

interface MathStageProps {
  astState: LimitAstState;
  shield: ShieldState | null;
  strictMode: boolean;
  lang: AppLang;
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
  onSetSelection: (selectedId: string | null, pairIds: string[]) => void;
  onApplyDragMove: (dragId: string, target: DragDropTarget) => void;
  onDragSandboxAction: (action: 'mul_div' | 'add_sub', rawExpr: string) => void;
  onApplyFreeStep: (rawExpr: string) => Promise<void>;
  onReplaceNodeExpr: (nodeId: string, rawExpr: string) => Promise<void>;
  onGroupPair: () => void;
  onCancelPair: () => void;
  onContextAction: (nodeId: string, rule: string) => void;
  onToggleStrictMode: () => void;
  onNextBoss: () => void;
  onForkAnotherWay: () => void;
}

const TRUST_ALLOW = new Set(['\\htmlId', '\\htmlClass', '\\htmlData', '\\htmlStyle']);
const FREE_CHIPS = ['sqrt(', '^(', '/', 'sin(', 'cos(', 'tan(', 'ln(', 'exp(', '|', 'x-'];

export function MathStage({
  astState,
  shield,
  strictMode,
  lang,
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
  onSetSelection,
  onApplyDragMove,
  onDragSandboxAction,
  onApplyFreeStep,
  onReplaceNodeExpr,
  onGroupPair,
  onCancelPair,
  onContextAction,
  onToggleStrictMode,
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

  // Clear expression range mode ("تحديد عبارة")
  const [rangeMode, setRangeMode] = useState(false);
  const [rangeStartId, setRangeStartId] = useState<string | null>(null);

  // Hover pill with node identity + X-Ray behavior
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    probe?: NodeProbe;
    role: string;
    label: string;
  } | null>(null);

  // Active mouse drag state + floating labeled drop overlays
  const [dragState, setDragState] = useState<{
    dragId: string;
    dragTex: string;
    dragPlain: string;
    dragRole: string;
    x: number;
    y: number;
    targets: DragDropTarget[];
    trayItems: TrayHoverItem[];
    hoveredTarget: DragDropTarget | null;
    hoveredTray: TrayHoverItem | null;
    targetTags: TargetOverlayTag[];
  } | null>(null);

  const dragOriginRef = useRef<{
    id: string;
    rawHitId: string;
    startX: number;
    startY: number;
    multi: boolean;
    shift: boolean;
    started: boolean;
    targets: DragDropTarget[];
    trayItems: TrayHoverItem[];
    dragTex: string;
    dragPlain: string;
    dragRole: string;
    hoveredTarget: DragDropTarget | null;
    hoveredTray: TrayHoverItem | null;
  } | null>(null);

  // Inline sub-expression editor
  const [inlineEditNodeId, setInlineEditNodeId] = useState<string | null>(null);
  const [inlineEditRaw, setInlineEditRaw] = useState('');
  const [inlineEditPreview, setInlineEditPreview] = useState('');
  const [inlineEditErr, setInlineEditErr] = useState('');

  // Live Sandbox Free-Step Scratchpad
  const [freeStepRaw, setFreeStepRaw] = useState('');
  const [freeStepPreview, setFreeStepPreview] = useState('');
  const [freeStepErr, setFreeStepErr] = useState('');
  const [freeBusy, setFreeBusy] = useState(false);

  // Right-click context menu
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; nodeId: string; actions: string[] } | null>(null);

  const interactiveTex = useMemo(() => limitStateToInteractiveKaTeX(astState), [astState]);
  const selectedExpr = useMemo(
    () => (selectedId ? findById(astState.body, selectedId) : null),
    [astState.body, selectedId]
  );
  const breadcrumbs = useMemo(
    () => (selectedId ? breadcrumbsTo(astState.body, selectedId) : []),
    [astState.body, selectedId]
  );
  const quickActions = useMemo(
    () => (selectedExpr ? availableNodeActions(astState.body, selectedExpr).filter((a) => a !== 'commute_left' && a !== 'commute_right' && a !== 'mul_one' && a !== 'add_zero' && a !== 'custom_factor' && a !== 'replace').slice(0, 7) : []),
    [astState.body, selectedExpr]
  );

  // Reset inline editor if selected expression disappears
  useEffect(() => {
    if (inlineEditNodeId && !findById(astState.body, inlineEditNodeId)) {
      setInlineEditNodeId(null);
      setInlineEditRaw('');
    }
  }, [astState.body, inlineEditNodeId]);

  // Clear range anchor if selection cleared
  useEffect(() => {
    if (!rangeMode) setRangeStartId(null);
  }, [rangeMode]);

  // Live preview for Inline Editor
  useEffect(() => {
    if (!inlineEditNodeId || !inlineEditRaw.trim()) {
      setInlineEditPreview('');
      setInlineEditErr('');
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await casRpc<{ ok: boolean; latex?: string }>('parse_expr', {
          raw: inlineEditRaw.trim(),
          var_name: astState.variable,
        });
        if (!cancelled) {
          setInlineEditPreview(res.latex || '');
          setInlineEditErr('');
        }
      } catch (err) {
        if (!cancelled) {
          setInlineEditPreview('');
          setInlineEditErr(err instanceof Error ? err.message : 'Invalid');
        }
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [inlineEditNodeId, inlineEditRaw, astState.variable]);

  // Live preview for Free-Step Scratchpad
  useEffect(() => {
    if (!freeStepRaw.trim()) {
      setFreeStepPreview('');
      setFreeStepErr('');
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await casRpc<{ ok: boolean; latex?: string }>('parse_expr', {
          raw: freeStepRaw.trim(),
          var_name: astState.variable,
        });
        if (!cancelled) {
          setFreeStepPreview(res.latex || '');
          setFreeStepErr('');
        }
      } catch (err) {
        if (!cancelled) {
          setFreeStepPreview('');
          setFreeStepErr(err instanceof Error ? err.message : 'Invalid');
        }
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [freeStepRaw, astState.variable]);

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

  // Rebuild hit index on resize and viewport scroll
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
    host.querySelectorAll('.selected, .pair-selected, .range-anchor, .drag-source, .drop-target, .cancel-target, .hovered').forEach((el) => {
      el.classList.remove('selected', 'pair-selected', 'range-anchor', 'drag-source', 'drop-target', 'cancel-target', 'hovered');
    });
    if (selectedId && pairIds.length < 2) {
      host.querySelector(`#${CSS.escape(selectedId)}`)?.classList.add('selected');
    }
    if (rangeStartId) {
      host.querySelector(`#${CSS.escape(rangeStartId)}`)?.classList.add('range-anchor');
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
        if (dragState.hoveredTarget?.targetId === t.targetId && dragState.hoveredTarget?.action === t.action) {
          el.classList.add('hovered');
        }
      }
    }
  }, [selectedId, pairIds, rangeStartId, dragState, interactiveTex]);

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

  function buildTargetOverlayTags(targets: DragDropTarget[]): TargetOverlayTag[] {
    const host = mathHostRef.current;
    const wrap = mathWrapRef.current;
    if (!host || !wrap) return [];
    const wRect = wrap.getBoundingClientRect();
    const order = ['CANCEL', 'ROOT_EXTRACT', 'MERGE_FRAC', 'SPLIT_FRAC', 'DISTRIBUTE', 'FACTOR', 'FORCED_FACTOR', 'COMMUTE'];
    const bestByTarget = new Map<string, DragDropTarget>();
    for (const t of targets) {
      // Skip noisy COMMUTE tags on equation overlay (available in tray / arrow keys!)
      if (t.action === 'COMMUTE' || t.action === 'FORCED_FACTOR') continue;
      const cur = bestByTarget.get(t.targetId);
      if (!cur || order.indexOf(t.action) < order.indexOf(cur.action)) {
        bestByTarget.set(t.targetId, t);
      }
    }
    const tags: TargetOverlayTag[] = [];
    bestByTarget.forEach((t) => {
      const el = host.querySelector(`#${CSS.escape(t.targetId)}`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      tags.push({
        key: `${t.targetId}_${t.action}`,
        targetId: t.targetId,
        badge: t.badge,
        action: t.action,
        x: (r.left + r.width / 2 - wRect.left) / zoom,
        y: (r.top - wRect.top) / zoom - 20,
      });
    });
    return tags.slice(0, 6);
  }

  function buildTrayItems(dragExpr: import('../../../core/ast/types').Expr, targets: DragDropTarget[]): TrayHoverItem[] {
    const order = ['CANCEL', 'ROOT_EXTRACT', 'MERGE_FRAC', 'SPLIT_FRAC', 'DISTRIBUTE', 'FACTOR', 'FORCED_FACTOR', 'COMMUTE'];
    const sorted = [...targets].sort((a, b) => order.indexOf(a.action) - order.indexOf(b.action));
    const seen = new Set<string>();
    const items: TrayHoverItem[] = [];
    for (const t of sorted) {
      if (t.action === 'COMMUTE') continue;
      const k = `${t.action}|${t.badge}`;
      if (seen.has(k)) continue;
      seen.add(k);
      items.push({ kind: 'ast', target: t });
      if (items.length >= 5) break;
    }
    const plain = toPlainText(dragExpr).replace(/−/g, '-').replace(/√\(/g, 'sqrt(').replace(/π/g, 'pi');
    if (plain && plain !== '0' && plain !== '1' && !plain.includes('∞')) {
      items.push({ kind: 'mul_div', rawExpr: plain, label: `${strings.dragMulDivLabel} (${plain.slice(0, 14)})` });
      items.push({ kind: 'add_sub', rawExpr: plain, label: `${strings.dragAddSubLabel} (${plain.slice(0, 14)})` });
    }
    return items;
  }

  function hitTestTray(clientX: number, clientY: number, trayItems: TrayHoverItem[]): TrayHoverItem | null {
    const cards = document.querySelectorAll('[data-tray-idx]');
    for (const el of cards) {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left - 4 && clientX <= r.right + 4 && clientY >= r.top - 4 && clientY <= r.bottom + 4) {
        const idx = parseInt(el.getAttribute('data-tray-idx') || '-1', 10);
        if (idx >= 0 && idx < trayItems.length) return trayItems[idx];
      }
    }
    return null;
  }

  function openInlineEditor(nodeId: string) {
    const node = findById(astState.body, nodeId);
    if (!node) return;
    const raw = toPlainText(node)
      .replace(/−/g, '-')
      .replace(/·/g, '*')
      .replace(/√\(/g, 'sqrt(')
      .replace(/π/g, 'pi');
    setInlineEditNodeId(nodeId);
    setInlineEditRaw(raw);
    setInlineEditPreview('');
    setInlineEditErr('');
  }

  async function submitInlineEdit() {
    if (!inlineEditNodeId || !inlineEditRaw.trim()) return;
    const nid = inlineEditNodeId;
    const raw = inlineEditRaw.trim();
    setInlineEditNodeId(null);
    await onReplaceNodeExpr(nid, raw);
  }

  async function submitFreeStep() {
    const raw = freeStepRaw.trim();
    if (!raw || freeBusy) return;
    setFreeBusy(true);
    try {
      await onApplyFreeStep(raw);
      setFreeStepRaw('');
      setFreeStepPreview('');
      setFreeStepErr('');
    } finally {
      setFreeBusy(false);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    setCtxMenu(null);
    const rawHit = hitTestClient(e.clientX, e.clientY, undefined, true);
    if (!rawHit) {
      if (!rangeMode) {
        onSelectNode(null, false);
        setInlineEditNodeId(null);
      }
      return;
    }

    // If user ALREADY has an expression selected and clicks inside that EXACT selected expression,
    // allow dragging the whole selected expression smoothly!
    let dragId = smartDefaultSelection(astState.body, rawHit);
    if (selectedId && selectedId !== astState.body.id) {
      const selNode = findById(astState.body, selectedId);
      if (selNode && findById(selNode, rawHit)) {
        dragId = selectedId;
      }
    }
    const expr = findById(astState.body, dragId);
    if (!expr) return;
    const targets = computeDropTargets(astState.body, dragId);
    const trayItems = buildTrayItems(expr, targets);
    dragOriginRef.current = {
      id: dragId,
      rawHitId: rawHit,
      startX: e.clientX,
      startY: e.clientY,
      multi: e.ctrlKey || e.metaKey,
      shift: e.shiftKey,
      started: false,
      targets,
      trayItems,
      dragTex: toCleanKaTeX(expr),
      dragPlain: toPlainText(expr),
      dragRole: humanNodeRole(astState.body, expr, lang),
      hoveredTarget: null,
      hoveredTray: null,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const orig = dragOriginRef.current;
    if (orig) {
      const dist = Math.hypot(e.clientX - orig.startX, e.clientY - orig.startY);
      if (!orig.started && dist > 7 && (orig.targets.length > 0 || orig.trayItems.length > 0)) {
        orig.started = true;
        setHoverInfo(null);
      }
      if (orig.started) {
        const hoveredTray = hitTestTray(e.clientX, e.clientY, orig.trayItems);
        const targetIdSet = new Set(orig.targets.map((t) => t.targetId));
        const hovId = hoveredTray ? null : hitTestClient(e.clientX, e.clientY, targetIdSet);
        const hoveredTarget = hovId ? pickPreferredTarget(orig.targets, hovId) : null;
        orig.hoveredTarget = hoveredTarget;
        orig.hoveredTray = hoveredTray;
        setDragState({
          dragId: orig.id,
          dragTex: orig.dragTex,
          dragPlain: orig.dragPlain,
          dragRole: orig.dragRole,
          x: e.clientX,
          y: e.clientY,
          targets: orig.targets,
          trayItems: orig.trayItems,
          hoveredTarget,
          hoveredTray,
          targetTags: buildTargetOverlayTags(orig.targets),
        });
      }
      return;
    }

    // Clear Hover Pill with identity + role + X-Ray behavior
    const hitId = hitTestClient(e.clientX, e.clientY);
    if (hitId) {
      const smartId = smartDefaultSelection(astState.body, hitId);
      const node = findById(astState.body, smartId);
      if (node) {
        const lbl = toPlainText(node);
        setHoverInfo({
          x: e.clientX + 14,
          y: e.clientY - 34,
          probe: xrayEnabled ? probes[smartId] || probes[hitId] : undefined,
          role: humanNodeRole(astState.body, node, lang),
          label: lbl.length <= 24 ? lbl : `${lbl.slice(0, 22)}…`,
        });
        return;
      }
    }
    if (hoverInfo) setHoverInfo(null);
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
      const chosenTarget = orig.hoveredTarget;
      const chosenTray = orig.hoveredTray;
      setDragState(null);
      if (chosenTray) {
        if (chosenTray.kind === 'ast') {
          onApplyDragMove(orig.id, chosenTray.target);
        } else if (chosenTray.kind === 'mul_div') {
          onDragSandboxAction('mul_div', chosenTray.rawExpr);
        } else if (chosenTray.kind === 'add_sub') {
          onDragSandboxAction('add_sub', chosenTray.rawExpr);
        }
        return;
      }
      if (chosenTarget) {
        onApplyDragMove(orig.id, chosenTarget);
      }
      return;
    }
    setDragState(null);

    const smartHit = smartDefaultSelection(astState.body, orig.rawHitId);

    // 1. Range Expression Selection ("تحديد عبارة" or Shift+Click)
    if (rangeMode) {
      if (!rangeStartId) {
        setRangeStartId(smartHit);
        onSetSelection(smartHit, []);
      } else {
        const res = selectExpressionRange(astState.body, rangeStartId, smartHit);
        setRangeMode(false);
        setRangeStartId(null);
        onSetSelection(res.selectedId, res.pairIds);
      }
      return;
    }
    if (orig.shift && selectedId) {
      const res = selectExpressionRange(astState.body, selectedId, smartHit);
      onSetSelection(res.selectedId, res.pairIds);
      return;
    }

    // 2. Ctrl+Click multi-select pair
    if (orig.multi) {
      onSelectNode(smartHit, true);
      return;
    }

    // 3. Re-clicking inside the ALREADY selected expression widens UP one level effortlessly!
    if (selectedId && pairIds.length < 2) {
      const curSel = findById(astState.body, selectedId);
      if (curSel && findById(curSel, orig.rawHitId) && selectedId !== astState.body.id) {
        const up = expandSelectionId(astState.body, selectedId);
        onSetSelection(up, []);
        return;
      }
    }

    onSetSelection(smartHit, []);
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

  function handleDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    const hitId = hitTestClient(e.clientX, e.clientY);
    if (!hitId) return;
    const targetId = selectedId && findById(findById(astState.body, selectedId) || astState.body, hitId)
      ? selectedId
      : smartDefaultSelection(astState.body, hitId);
    openInlineEditor(targetId);
  }

  function handleContextMenu(e: React.MouseEvent<HTMLDivElement>) {
    e.preventDefault();
    const hitId = hitTestClient(e.clientX, e.clientY);
    if (!hitId) return;
    const targetId = selectedId && findById(findById(astState.body, selectedId) || astState.body, hitId)
      ? selectedId
      : smartDefaultSelection(astState.body, hitId);
    const node = findById(astState.body, targetId);
    if (!node) return;
    onSetSelection(targetId, []);
    const acts = availableNodeActions(astState.body, node);
    setCtxMenu({
      x: Math.min(window.innerWidth - 210, e.clientX),
      y: Math.min(window.innerHeight - 320, e.clientY),
      nodeId: targetId,
      actions: acts,
    });
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom((z) => Math.max(0.55, Math.min(2.0, Math.round((z + delta) * 100) / 100)));
      return;
    }
    // Smooth Wheel Expression Hierarchy Navigation when a node is selected!
    if (selectedId && Math.abs(e.deltaY) > 6) {
      e.preventDefault();
      if (e.deltaY < 0) {
        onSetSelection(expandSelectionId(astState.body, selectedId), []);
      } else {
        const down = shrinkSelectionId(astState.body, selectedId);
        if (down) onSetSelection(down, []);
      }
    }
  }

  // Clear Goal Text derived from shield + strictMode
  const goalText = useMemo(() => {
    if (!strictMode) return strings.goalFreeSandbox;
    const code = shield?.code || '';
    if (code === 'NEED_SIGN') return strings.goalNeedSign;
    if (code === 'NEED_SQUEEZE') return strings.goalNeedSqueeze;
    if (shield?.is_indeterminate) return strings.goalIndet.replace('{code}', shield.label || code);
    if (shield?.is_ready) return strings.goalReady;
    return strings.goalFreeSandbox;
  }, [shield, strictMode, strings]);

  return (
    <div className="stage-card" data-testid="math-stage">
      {/* 1. Clear Goal & Mode Banner */}
      <div className="stage-toolbar stage-goal-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
          <Target size={13} color={shield?.is_indeterminate ? 'var(--amber)' : shield?.is_ready ? 'var(--green)' : 'var(--teal)'} style={{ flexShrink: 0 }} />
          <span className="goal-text" title={goalText}>
            <strong>{strings.goalLabel}:</strong> {goalText}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <button
            type="button"
            className={`mode-switch-pill ${!strictMode ? 'sandbox' : 'exam'}`}
            onClick={onToggleStrictMode}
            data-testid="btn-stage-mode-toggle"
            title={strictMode ? strings.strictModeOn : strings.strictModeOff}
          >
            {strictMode ? <ShieldCheck size={12} /> : <FlaskConical size={12} />}
            <span>{strictMode ? strings.strictModeOn : 'Sandbox حر'}</span>
          </button>

          <button
            type="button"
            className={`ctrl-btn ${rangeMode ? 'active' : ''}`}
            style={{ height: 26, fontSize: 11, padding: '0 8px' }}
            onClick={() => {
              setRangeMode((v) => !v);
              setRangeStartId(null);
            }}
            data-testid="btn-range-select"
          >
            <Layers size={12} />
            {rangeMode ? strings.selectRangeActive : strings.selectRangeBtn}
          </button>

          <button
            type="button"
            className="ctrl-btn icon-only"
            style={{ width: 25, height: 25 }}
            onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.1).toFixed(2)))}
            title="Zoom Out"
          >
            <ZoomOut size={12} />
          </button>
          <span style={{ fontSize: 10.5, minWidth: 34, textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="ctrl-btn icon-only"
            style={{ width: 25, height: 25 }}
            onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.1).toFixed(2)))}
            title="Zoom In"
          >
            <ZoomIn size={12} />
          </button>
          <button
            type="button"
            className="ctrl-btn icon-only"
            style={{ width: 25, height: 25 }}
            onClick={() => setZoom(1.0)}
            title="Fit 100%"
          >
            <Maximize2 size={11} />
          </button>
        </div>
      </div>

      {/* 2. Integrated Expression Selector & Ancestor Escalator (Right Above the Equation!) */}
      <div className="expr-selector-strip" data-testid="breadcrumb-bar">
        {breadcrumbs.length === 0 ? (
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {strings.clickAgainTip}
          </span>
        ) : (
          <>
            <button
              type="button"
              className="sel-step-btn"
              onClick={() => selectedId && onSetSelection(expandSelectionId(astState.body, selectedId), [])}
              disabled={selectedId === astState.body.id}
              title={strings.expandSelBtn}
            >
              <ChevronUp size={13} />
              <span>{strings.expandSelBtn}</span>
            </button>
            <button
              type="button"
              className="sel-step-btn"
              onClick={() => {
                if (!selectedId) return;
                const d = shrinkSelectionId(astState.body, selectedId);
                if (d) onSetSelection(d, []);
              }}
              disabled={!selectedId || !shrinkSelectionId(astState.body, selectedId)}
              title={strings.shrinkSelBtn}
            >
              <ChevronDown size={13} />
              <span>{strings.shrinkSelBtn}</span>
            </button>
            <span className="sel-divider" />
            <div className="sel-chain">
              {breadcrumbs.map((bc, idx) => (
                <span key={bc.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {idx > 0 && <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>›</span>}
                  <button
                    type="button"
                    className={`bc-chip ${bc.id === selectedId ? 'active' : ''}`}
                    onClick={() => onSetSelection(bc.id, [])}
                  >
                    <span className="bc-role">{humanNodeRole(astState.body, bc.expr, lang)}</span>
                    <span className="math-ltr">{bc.label}</span>
                  </button>
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 3. Interactive Math Viewport */}
      <div
        ref={viewportRef}
        className={`stage-viewport ${rangeMode ? 'range-mode' : ''} ${(selectedExpr && !solvedValue) || dragState ? 'has-bottom-bar' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          setHoverInfo(null);
        }}
        onDoubleClick={handleDoubleClick}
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

          {/* Clear Floating Target Labels while dragging */}
          {dragState && dragState.targetTags.length > 0 && (
            <div className="target-tags-layer">
              {dragState.targetTags.map((tag) => (
                <span
                  key={tag.key}
                  className={`target-tag-pill ${tag.action === 'CANCEL' ? 'cancel' : ''} ${dragState.hoveredTarget?.targetId === tag.targetId ? 'active' : ''}`}
                  style={{ left: tag.x, top: tag.y }}
                >
                  {tag.badge}
                </span>
              ))}
            </div>
          )}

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

        {/* Big Clear Drag Drop Action Tray (appears during any drag!) */}
        {dragState && dragState.trayItems.length > 0 && (
          <div className="drag-tray" data-testid="drag-action-tray">
            <div className="drag-tray-head">
              <span>{strings.dragTrayTitle}</span>
              <span className="math-ltr drag-tray-expr">
                <KaTeXMath tex={dragState.dragTex} />
              </span>
            </div>
            <div className="drag-tray-cards">
              {dragState.trayItems.map((item, idx) => {
                const isHov = dragState.hoveredTray === item;
                const isCancel = item.kind === 'ast' && item.target.action === 'CANCEL';
                const isPower = item.kind !== 'ast';
                return (
                  <div
                    key={idx}
                    data-tray-idx={idx}
                    className={`tray-card ${isCancel ? 'cancel' : isPower ? 'power' : 'ast'} ${isHov ? 'hovered' : ''}`}
                  >
                    <Sparkles size={13} />
                    <span>{item.kind === 'ast' ? item.target.badge : item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* On-Stage Floating Quick Actions Bar for Selected Expression */}
        {selectedExpr && !dragState && !solvedValue && (
          <div className="floating-sel-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            <div className="floating-sel-head">
              <span className="sel-role-badge">{humanNodeRole(astState.body, selectedExpr, lang)}</span>
              <span className="math-ltr floating-sel-math">
                <KaTeXMath tex={toCleanKaTeX(selectedExpr)} />
              </span>
            </div>
            <div className="floating-sel-actions">
              {pairIds.length >= 2 && (
                <>
                  <button type="button" className="tool-btn violet" style={{ height: 26, fontSize: 11 }} onClick={onGroupPair}>
                    <Layers size={12} />
                    {strings.groupSelected}
                  </button>
                  {pairIds.length === 2 && (
                    <button type="button" className="tool-btn teal" style={{ height: 26, fontSize: 11 }} onClick={onCancelPair}>
                      <Scissors size={12} />
                      {strings.cancelPair}
                    </button>
                  )}
                </>
              )}
              {pairIds.length < 2 &&
                quickActions.map((act) => (
                  <button
                    key={act}
                    type="button"
                    className={`tool-btn ${act === 'cancel' ? 'teal' : act === 'conj_2' || act === 'conj_n' ? 'violet' : 'blue'}`}
                    style={{ height: 26, fontSize: 11 }}
                    onClick={() => onContextAction(selectedExpr.id, act)}
                  >
                    {strings.nodeActions[act] || act}
                  </button>
                ))}
              <button
                type="button"
                className="tool-btn amber"
                style={{ height: 26, fontSize: 11 }}
                onClick={() => openInlineEditor(selectedExpr.id)}
                data-testid="btn-inline-edit"
              >
                <Pencil size={11} />
                {strings.editInlineBtn}
              </button>
              <button
                type="button"
                className="ctrl-btn icon-only"
                style={{ width: 24, height: 24 }}
                onClick={() => onSetSelection(null, [])}
              >
                <X size={12} />
              </button>
            </div>

            {/* Inline Editor for Selected Sub-Expression */}
            {inlineEditNodeId === selectedExpr.id && (
              <div className="inline-expr-editor">
                <input
                  type="text"
                  autoFocus
                  className="field-input math-input"
                  style={{ height: 32, fontSize: 12.5 }}
                  value={inlineEditRaw}
                  onChange={(e) => setInlineEditRaw(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submitInlineEdit();
                    if (e.key === 'Escape') setInlineEditNodeId(null);
                  }}
                />
                {inlineEditPreview && (
                  <span className="inline-preview math-ltr">
                    <KaTeXMath tex={inlineEditPreview} />
                  </span>
                )}
                {inlineEditErr && <span style={{ color: 'var(--red)', fontSize: 10.5 }}>{inlineEditErr}</span>}
                <button type="button" className="tool-btn green" style={{ height: 30 }} onClick={() => void submitInlineEdit()}>
                  <Check size={13} />
                </button>
                <button type="button" className="ctrl-btn icon-only" style={{ width: 30, height: 30 }} onClick={() => setInlineEditNodeId(null)}>
                  <X size={13} />
                </button>
              </div>
            )}
          </div>
        )}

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

      {/* 4. Live Sandbox Free-Step Scratchpad (Do LITERALLY Anything Directly!) */}
      <div className="sandbox-line-bar" data-testid="sandbox-free-line">
        <span className="sandbox-line-label">
          <FlaskConical size={12} color="var(--teal)" />
          {strings.freeStepLabel}
        </span>
        <div className="sandbox-line-input-wrap">
          <input
            type="text"
            className="field-input math-input sandbox-line-input"
            placeholder={strings.freeStepPlaceholder}
            value={freeStepRaw}
            onChange={(e) => setFreeStepRaw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitFreeStep();
            }}
            data-testid="sandbox-step-input"
          />
          <div className="sandbox-mini-chips">
            {FREE_CHIPS.map((c) => (
              <button
                key={c}
                type="button"
                className="sym-key math-ltr"
                style={{ padding: '2px 6px', fontSize: 10.5 }}
                onClick={() => setFreeStepRaw((v) => `${v}${c}`)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        {(freeStepPreview || freeStepErr) && (
          <div className="sandbox-line-preview math-ltr">
            {freeStepPreview ? <KaTeXMath tex={freeStepPreview} /> : <span style={{ color: 'var(--red)', fontSize: 11 }}>{freeStepErr}</span>}
          </div>
        )}
        <button
          type="button"
          className="tool-btn green"
          disabled={!freeStepRaw.trim() || freeBusy}
          onClick={() => void submitFreeStep()}
          data-testid="btn-apply-free-step"
        >
          <Send size={12} />
          {strings.applyStepBtn}
        </button>
      </div>

      {/* Clear Hover Pill (Identity + Role + X-Ray Behavior) */}
      {hoverInfo && !dragState && (
        <div
          className={`xray-tooltip ${hoverInfo.probe?.kind || 'info'}`}
          style={{ left: hoverInfo.x, top: hoverInfo.y, display: 'flex', alignItems: 'center', gap: 6 }}
          data-testid="xray-tooltip"
        >
          <span style={{ color: 'var(--text-sec)', fontWeight: 700, fontSize: 10.5 }}>{hoverInfo.role}:</span>
          <span style={{ color: '#fff' }}>{hoverInfo.label}</span>
          {hoverInfo.probe && <span style={{ opacity: 0.92 }}>| {hoverInfo.probe.text}</span>}
        </div>
      )}

      {/* Drag Ghost & Live Preview */}
      {dragState && (
        <>
          <div className="drag-ghost math-ltr" style={{ left: dragState.x, top: dragState.y }}>
            <div style={{ fontSize: 9.5, color: 'var(--teal)', textAlign: 'center', marginBottom: 2 }}>{dragState.dragRole}</div>
            <KaTeXMath tex={dragState.dragTex} />
          </div>
          {dragState.hoveredTarget && !dragState.hoveredTray && (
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
          <button
            type="button"
            className="ctx-item"
            style={{ color: 'var(--amber)' }}
            onClick={() => {
              const nid = ctxMenu.nodeId;
              setCtxMenu(null);
              openInlineEditor(nid);
            }}
          >
            <span>✎ {strings.editInlineBtn}</span>
          </button>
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
