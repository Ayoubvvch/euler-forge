import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlaskConical,
  RefreshCw,
  Tag,
  Trophy,
  ScanEye,
  Volume2,
  VolumeX,
  Keyboard,
  PanelRightClose,
  PanelRightOpen,
  X,
  AlertTriangle,
  Info,
  CheckCircle2,
  ShieldCheck,
  ShieldOff,
  Download,
} from 'lucide-react';
import { targetSympyString } from '../../core/ast/katex';
import {
  cancelAcrossFrac,
  commuteSibling,
  findById,
  groupSelectedTerms,
  invertFraction,
  mulOne,
  addZero,
  replaceById,
  splitFraction,
  ungroup,
} from '../../core/ast/ops';
import type {
  DragDropTarget,
  Expr,
  LimitAstState,
  MicroscopeData,
  NodeProbe,
  OracleVerdict,
  ProofAuditResult,
  SandboxOptions,
  SessionMeta,
  ShieldState,
  SignStudyInfo,
} from '../../core/ast/types';
import { synthFx } from '../../core/audio/synthFx';
import { casRpc } from '../../core/cas/bridge';
import {
  deleteCustomLimit,
  recordBossVictory,
  recordTrapCaught,
  saveCustomLimitToVault,
  saveProgress,
  type AppLang,
  type EulerProgressData,
  type SavedCustomLimit,
} from '../../core/storage/progressStore';
import {
  createDag,
  forkFromRoot,
  getPathToNode,
  jumpToNode,
  pushStep,
  redoDag,
  undoDag,
  type DerivationDagState,
} from '../../core/tree/derivationDag';
import { localizeShieldSummary, type I18nStrings } from '../../ui/i18n';
import { ActionDock, type PopoverKind } from './components/ActionDock';
import { BossShieldBar } from './components/BossShieldBar';
import { CustomLimitModal } from './components/CustomLimitModal';
import { DerivationTree } from './components/DerivationTree';
import { MasteryDrawer } from './components/MasteryDrawer';
import { MathStage } from './components/MathStage';
import { MicroscopePanel } from './components/MicroscopePanel';
import { ProofAuditModal } from './components/ProofAuditPanel';
import { SignStudyModal } from './components/SignStudyModal';
import { UpdateModal } from './components/UpdateModal';
import type { WataniyatBossItem } from './wataniyatBank';

interface LimitsWorkspaceProps {
  strings: I18nStrings;
  lang: AppLang;
  onChangeLang: (l: AppLang) => void;
  progress: EulerProgressData;
  onUpdateProgress: (p: EulerProgressData) => void;
}

const TECHNIQUE_ORDER = [
  'all',
  'poly_factor',
  'sqrt_conjugate',
  'nth_root',
  'trig',
  'ln_limits',
  'exp_limits',
  'add_sub_zero',
  'hybrid',
  'seq_limits',
];

export function LimitsWorkspace({
  strings,
  lang,
  onChangeLang,
  progress,
  onUpdateProgress,
}: LimitsWorkspaceProps) {
  const [technique, setTechnique] = useState<string>('poly_factor');
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(1);
  const [dag, setDag] = useState<DerivationDagState | null>(null);
  const [meta, setMeta] = useState<SessionMeta | null>(null);
  const [options, setOptions] = useState<SandboxOptions | null>(null);
  const [probes, setProbes] = useState<Record<string, NodeProbe>>({});
  const [microscope, setMicroscope] = useState<MicroscopeData | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pairIds, setPairIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; kind: 'ok' | 'info' | 'warn' | 'trap' } | null>(null);
  const [shatterSeq, setShatterSeq] = useState(0);
  const [slashEvent, setSlashEvent] = useState<{ seq: number; idA: string; idB: string } | null>(null);
  const slashSeqRef = useRef(0);
  const telemetrySeqRef = useRef(0);
  const replayTimersRef = useRef<number[]>([]);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [usedReveal, setUsedReveal] = useState(false);

  const clearReplayTimers = useCallback(() => {
    for (const id of replayTimersRef.current) window.clearTimeout(id);
    replayTimersRef.current = [];
  }, []);

  useEffect(() => () => clearReplayTimers(), [clearReplayTimers]);

  // Panels & Modals
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [rightTab, setRightTab] = useState<'graph' | 'squeeze' | 'vault'>('graph');
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [showMastery, setShowMastery] = useState(false);
  const [showSeedModal, setShowSeedModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [hasUpdateBadge, setHasUpdateBadge] = useState(false);
  const [seedInput, setSeedInput] = useState('');
  const [externalPopover, setExternalPopover] = useState<{ kind: PopoverKind; nodeId?: string } | null>(null);

  // v1.1 Strict Mode, Sign Study & Proof Audit state
  const [signStudyPassed, setSignStudyPassed] = useState(false);
  const [squeezePassed, setSqueezePassed] = useState(false);
  const [signStudyModal, setSignStudyModal] = useState<SignStudyInfo | null>(null);
  const [auditModal, setAuditModal] = useState<ProofAuditResult | null>(null);
  const [lastAudit, setLastAudit] = useState<ProofAuditResult | null>(null);
  const [lastSolvedRanked, setLastSolvedRanked] = useState(true);

  // Squeeze & Reveal state
  const [lowerRaw, setLowerRaw] = useState('');
  const [upperRaw, setUpperRaw] = useState('');
  const [squeezeResult, setSqueezeResult] = useState<{
    valid_inequality: boolean;
    shattered: boolean;
    lim_lower: string;
    lim_upper: string;
    limit_value: string;
    note: string;
  } | null>(null);
  const [revealData, setRevealData] = useState<{
    answer_latex: string;
    trap_alert: string;
    expected_tools: string[];
    steps: Array<{ title: string; explanation: string; latex: string }>;
  } | null>(null);

  const curNode = dag ? dag.nodes[dag.currentId] : null;
  const rootNode = dag ? dag.nodes[dag.rootId] : null;
  const curAst = curNode?.astState ?? null;

  // Keep synth mute in sync
  useEffect(() => {
    synthFx.setMuted(!progress.soundEnabled);
  }, [progress.soundEnabled]);

  const refreshSideTelemetry = useCallback(
    async (origAst: LimitAstState, currAst: LimitAstState, lowR = lowerRaw, upR = upperRaw) => {
      const seq = ++telemetrySeqRef.current;
      const tStr = targetSympyString(currAst);
      const [optRes, prRes, micRes] = await Promise.allSettled([
        casRpc<{ ok: boolean; options: SandboxOptions }>('get_options', {
          ast: currAst.body,
          var_name: currAst.variable,
          target_str: tStr,
          direction: currAst.dir,
          lang,
        }),
        casRpc<{ ok: boolean; probes: Record<string, NodeProbe> }>('probe_nodes', {
          ast: currAst.body,
          var_name: currAst.variable,
          target_str: tStr,
          direction: currAst.dir,
        }),
        casRpc<MicroscopeData & { ok: boolean }>('microscope', {
          orig_ast: origAst.body,
          curr_ast: currAst.body,
          var_name: currAst.variable,
          target_str: tStr,
          direction: currAst.dir,
          lower_raw: lowR,
          upper_raw: upR,
        }),
      ]);
      // Drop stale responses if a newer action/boss already fired
      if (seq !== telemetrySeqRef.current) return;
      if (optRes.status === 'fulfilled') setOptions(optRes.value.options);
      if (prRes.status === 'fulfilled') setProbes(prRes.value.probes || {});
      if (micRes.status === 'fulfilled') setMicroscope({ table: micRes.value.table, plot: micRes.value.plot });
    },
    [lowerRaw, upperRaw, lang]
  );

  const startSession = useCallback(
    async (tech: string, diff: number, explicitSeed?: string) => {
      clearReplayTimers();
      setBusy(true);
      setBootError(null);
      setSelectedId(null);
      setPairIds([]);
      setSqueezeResult(null);
      setRevealData(null);
      setUsedReveal(false);
      setSignStudyPassed(false);
      setSqueezePassed(false);
      setSignStudyModal(null);
      setAuditModal(null);
      setLastAudit(null);
      setLastSolvedRanked(true);
      setLowerRaw('');
      setUpperRaw('');
      try {
        const res = await casRpc<{
          ok: boolean;
          astState: LimitAstState;
          shield: ShieldState;
          options: SandboxOptions;
          meta: SessionMeta;
        }>('create_session', {
          technique: tech,
          difficulty: diff,
          seed: explicitSeed || undefined,
          lang,
        });
        const newDag = createDag(res.astState, res.shield, res.meta.seed === 'CUSTOM' ? 'Start' : res.meta.seed, res.shield.form_summary);
        setDag(newDag);
        setMeta(res.meta);
        setOptions(res.options);
        setFeedback({
          text: localizeShieldSummary(res.shield.code, res.shield.form_summary, lang),
          kind: res.shield.is_indeterminate ? 'warn' : 'info',
        });
        await refreshSideTelemetry(res.astState, res.astState, '', '');
      } catch (err) {
        setBootError(err instanceof Error ? err.message : strings.casOfflineError);
      } finally {
        setBusy(false);
      }
    },
    [refreshSideTelemetry, strings.casOfflineError, lang]
  );

  const loadCustomSession = useCallback(
    async (
      expr_raw: string,
      var_name: 'x' | 'n',
      point_raw: string,
      side: 'both' | 'right' | 'left',
      suggestedSqueeze?: { lower: string; upper: string }
    ) => {
      setBusy(true);
      setBootError(null);
      setSelectedId(null);
      setPairIds([]);
      setSqueezeResult(null);
      setRevealData(null);
      setUsedReveal(false);
      setSignStudyPassed(false);
      setSqueezePassed(false);
      setSignStudyModal(null);
      setAuditModal(null);
      setLastAudit(null);
      setLastSolvedRanked(true);
      const low = suggestedSqueeze?.lower ?? '';
      const up = suggestedSqueeze?.upper ?? '';
      setLowerRaw(low);
      setUpperRaw(up);
      if (suggestedSqueeze) setRightTab('squeeze');
      try {
        const res = await casRpc<{
          ok: boolean;
          astState: LimitAstState;
          shield: ShieldState;
          options: SandboxOptions;
          meta: SessionMeta;
        }>('create_custom_session', { expr_raw, var_name, point_raw, side, lang });
        setDag(createDag(res.astState, res.shield, 'Custom', res.shield.form_summary));
        setMeta(res.meta);
        setOptions(res.options);
        setFeedback({
          text: localizeShieldSummary(res.shield.code, res.shield.form_summary, lang),
          kind: res.shield.is_indeterminate ? 'warn' : 'info',
        });
        await refreshSideTelemetry(res.astState, res.astState, low, up);
      } catch (err) {
        setFeedback({ text: err instanceof Error ? err.message : 'Invalid expression', kind: 'trap' });
      } finally {
        setBusy(false);
      }
    },
    [refreshSideTelemetry, lang]
  );

  // Initial boot session
  useEffect(() => {
    void startSession('poly_factor', 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh localized options when UI language switches
  useEffect(() => {
    if (!rootNode || !curAst) return;
    void refreshSideTelemetry(rootNode.astState, curAst);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  // Re-fetch microscope curves when squeeze bounds change (debounced)
  useEffect(() => {
    if (!rootNode || !curAst) return;
    if (!lowerRaw.trim() && !upperRaw.trim()) return;
    const t = setTimeout(() => {
      void refreshSideTelemetry(rootNode.astState, curAst, lowerRaw, upperRaw);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowerRaw, upperRaw]);

  const commitLocalAst = useCallback(
    async (
      newBody: Expr,
      label: string,
      addedGuards: string[] = [],
      subA?: Expr,
      subB?: Expr,
      defaultNote = ''
    ) => {
      if (!dag || !curAst || !rootNode) return;
      const nextAst: LimitAstState = { ...curAst, body: newBody };
      const tStr = targetSympyString(nextAst);
      setSelectedId(null);
      setPairIds([]);
      synthFx.playTransform();

      try {
        const [orRes, shRes] = await Promise.all([
          casRpc<{ ok: boolean; oracle: OracleVerdict }>('verify_oracle', {
            ast_a: curAst.body,
            ast_b: newBody,
            var_name: nextAst.variable,
            target_str: tStr,
            direction: nextAst.dir,
            sub_a: subA,
            sub_b: subB,
            lang,
          }),
          casRpc<{ ok: boolean; shield: ShieldState }>('classify_shield', {
            ast: newBody,
            var_name: nextAst.variable,
            target_str: tStr,
            direction: nextAst.dir,
            lang,
          }),
        ]);

        const isTrap =
          orRes.oracle.status === 'SIGN_TRAP' ||
          orRes.oracle.status === 'WRONG_MOVE' ||
          orRes.oracle.status === 'ILLEGAL_PARTIAL_LIMIT';

        if (isTrap) {
          synthFx.playTrap();
          onUpdateProgress(recordTrapCaught(progressRef.current, meta?.technique || technique));
        }

        // Transforming the expression invalidates prior sign/squeeze verification
        setSignStudyPassed(false);
        setSqueezePassed(false);
        setLastAudit(null);

        const noteTxt = isTrap ? orRes.oracle.note : defaultNote || orRes.oracle.note;
        const nextDag = pushStep(dag, {
          astState: nextAst,
          label,
          note: noteTxt,
          noteKind: isTrap ? 'trap' : 'ok',
          shield: shRes.shield,
          oracle: orRes.oracle,
          addedGuards,
        });
        setDag(nextDag);
        setFeedback({ text: noteTxt || shRes.shield.form_summary, kind: isTrap ? 'trap' : 'ok' });
        await refreshSideTelemetry(rootNode.astState, nextAst);
      } catch (err) {
        setFeedback({ text: err instanceof Error ? err.message : 'Verification error', kind: 'warn' });
        setDag(pushStep(dag, { astState: nextAst, label, note: defaultNote, noteKind: 'info' }));
      }
    },
    [dag, curAst, rootNode, onUpdateProgress, meta?.technique, technique, refreshSideTelemetry, lang]
  );

  const handleGlobalAction = useCallback(
    async (action: string, scope: string, optionId: string, payload?: Record<string, unknown>) => {
      if (!dag || !curAst || !rootNode) return;
      setBusy(true);
      setSelectedId(null);
      setPairIds([]);
      try {
        const tStr = targetSympyString(curAst);
        const res = await casRpc<{
          ok: boolean;
          astState: LimitAstState;
          shield: ShieldState;
          oracle: OracleVerdict;
          options: SandboxOptions;
          label: string;
          note: string;
          note_kind: 'ok' | 'info' | 'warn' | 'trap';
          is_coord_sub: boolean;
        }>('apply_global_action', {
          ast: curAst.body,
          action,
          scope,
          option_id: optionId,
          payload: payload || {},
          var_name: curAst.variable,
          target_str: tStr,
          direction: curAst.dir,
          lang,
        });

        const isTrap =
          res.note_kind === 'trap' ||
          res.oracle.status === 'SIGN_TRAP' ||
          res.oracle.status === 'WRONG_MOVE';

        if (isTrap) {
          synthFx.playTrap();
          onUpdateProgress(recordTrapCaught(progressRef.current, meta?.technique || technique));
        } else if (action === 'cancel') {
          synthFx.playSlash();
        } else {
          synthFx.playTransform();
        }

        setSignStudyPassed(false);
        setSqueezePassed(false);
        setLastAudit(null);

        const nextDag = pushStep(dag, {
          astState: res.astState,
          label: res.label,
          note: res.note,
          noteKind: isTrap ? 'trap' : res.note_kind,
          shield: res.shield,
          oracle: res.oracle,
        });
        setDag(nextDag);
        setOptions(res.options);
        setFeedback({ text: res.note || res.shield.form_summary, kind: isTrap ? 'trap' : res.note_kind });
        await refreshSideTelemetry(res.is_coord_sub ? res.astState : rootNode.astState, res.astState);
      } catch (err) {
        setFeedback({ text: err instanceof Error ? err.message : 'Action failed', kind: 'warn' });
      } finally {
        setBusy(false);
      }
    },
    [dag, curAst, rootNode, onUpdateProgress, meta?.technique, technique, refreshSideTelemetry, lang]
  );

  const handleNodeAction = useCallback(
    async (nodeId: string, rule: string, arg = '') => {
      if (!dag || !curAst || !rootNode) return;
      const target = findById(curAst.body, nodeId);
      if (!target) return;

      // Pure TS instant moves (<1ms)
      if (rule === 'commute_left') {
        const mv = commuteSibling(curAst.body, nodeId, -1);
        if (mv) await commitLocalAst(mv, 'Move ←');
        return;
      }
      if (rule === 'commute_right') {
        const mv = commuteSibling(curAst.body, nodeId, 1);
        if (mv) await commitLocalAst(mv, 'Move →');
        return;
      }
      if (rule === 'ungroup') {
        const ug = ungroup(curAst.body, nodeId);
        if (ug) await commitLocalAst(ug, 'Ungroup');
        return;
      }
      if (rule === 'split_frac') {
        const sp = splitFraction(curAst.body, nodeId);
        if (sp) await commitLocalAst(sp, 'Split Frac');
        return;
      }
      if (rule === 'invert_frac') {
        const iv = invertFraction(curAst.body, nodeId);
        if (iv) await commitLocalAst(iv, 'Invert Frac');
        return;
      }

      if (rule === 'mul_one' && arg) {
        try {
          const parsed = await casRpc<{ ok: boolean; ast: Expr }>('parse_expr', { raw: arg, var_name: curAst.variable });
          await commitLocalAst(mulOne(curAst.body, nodeId, parsed.ast), `×/÷ ${arg}`);
        } catch (err) {
          setFeedback({ text: err instanceof Error ? err.message : 'Invalid E', kind: 'warn' });
        }
        return;
      }
      if (rule === 'add_zero' && arg) {
        try {
          const parsed = await casRpc<{ ok: boolean; ast: Expr }>('parse_expr', { raw: arg, var_name: curAst.variable });
          await commitLocalAst(addZero(curAst.body, nodeId, parsed.ast), `±${arg}`);
        } catch (err) {
          setFeedback({ text: err instanceof Error ? err.message : 'Invalid E', kind: 'warn' });
        }
        return;
      }

      // Localized SymPy CAS transform
      setBusy(true);
      try {
        const tStr = targetSympyString(curAst);
        const res = await casRpc<{
          ok: boolean;
          result: { new_sub_ast: Expr; label: string; note: string; note_kind: 'ok' | 'info' | 'warn' | 'trap' };
        }>('transform_local', {
          full_ast: curAst.body,
          sub_ast: target,
          rule: rule === 'mul_one' ? 'mul_div' : rule === 'add_zero' ? 'add_sub' : rule,
          var_name: curAst.variable,
          target_str: tStr,
          direction: curAst.dir,
          arg_raw: arg,
          lang,
        });
        const r = res.result;
        if (r.note_kind === 'trap') {
          synthFx.playTrap();
          onUpdateProgress(recordTrapCaught(progress, meta?.technique || technique));
          setFeedback({ text: r.note, kind: 'trap' });
          return;
        }
        const replaced = replaceById(curAst.body, nodeId, r.new_sub_ast);
        await commitLocalAst(replaced, r.label, [], target, r.new_sub_ast, r.note);
      } catch (err) {
        setFeedback({ text: err instanceof Error ? err.message : 'Transform failed', kind: 'warn' });
      } finally {
        setBusy(false);
      }
    },
    [dag, curAst, rootNode, commitLocalAst, progress, onUpdateProgress, meta?.technique, technique, lang]
  );

  const handleDragMove = useCallback(
    async (dragId: string, target: DragDropTarget) => {
      if (target.action === 'CANCEL') {
        slashSeqRef.current += 1;
        setSlashEvent({ seq: slashSeqRef.current, idA: dragId, idB: target.targetId });
        synthFx.playSlash();
        await new Promise((r) => setTimeout(r, 170));
      }
      await commitLocalAst(
        target.resultExpr,
        target.badge,
        target.guard ? [target.guard] : [],
        undefined,
        undefined,
        target.guard ? `${target.badge} (${target.guard})` : target.badge
      );
    },
    [commitLocalAst]
  );

  const handleSelectNode = useCallback((id: string | null, multi: boolean) => {
    if (!id) {
      setSelectedId(null);
      setPairIds([]);
      return;
    }
    synthFx.playSelect();
    if (multi) {
      setPairIds((prev) => {
        if (prev.includes(id)) return prev.filter((p) => p !== id);
        return [...prev, id];
      });
      setSelectedId(id);
    } else {
      setPairIds([]);
      setSelectedId(id);
    }
  }, []);

  const handleGroupPair = useCallback(async () => {
    if (!curAst || pairIds.length < 2) return;
    const grouped = groupSelectedTerms(curAst.body, pairIds);
    if (!grouped) {
      setFeedback({ text: 'Select sibling terms inside the same sum to group.', kind: 'warn' });
      return;
    }
    await commitLocalAst(grouped, 'Group (…)');
  }, [curAst, pairIds, commitLocalAst]);

  const handleCancelPair = useCallback(async () => {
    if (!curAst || pairIds.length !== 2) return;
    const res = cancelAcrossFrac(curAst.body, pairIds[0], pairIds[1]);
    if (!res) {
      setFeedback({ text: 'Select matching factors across a fraction bar to cancel.', kind: 'warn' });
      return;
    }
    slashSeqRef.current += 1;
    setSlashEvent({ seq: slashSeqRef.current, idA: pairIds[0], idB: pairIds[1] });
    synthFx.playSlash();
    await new Promise((r) => setTimeout(r, 170));
    await commitLocalAst(res.expr, 'Pair Cancel', [res.guard], undefined, undefined, `Cancelled (${res.guard})`);
  }, [curAst, pairIds, commitLocalAst]);

  const finalizeEvaluation = useCallback(
    async (ranked: boolean, auditObj: ProofAuditResult | null, overrideSignPassed = signStudyPassed) => {
      if (!dag || !curAst) return;
      setBusy(true);
      try {
        const res = await casRpc<{
          ok: boolean;
          value: string;
          latex: string;
          shattered: boolean;
          note: string;
        }>('evaluate_limit', {
          ast: curAst.body,
          var_name: curAst.variable,
          target_str: targetSympyString(curAst),
          direction: curAst.dir,
          lang,
        });

        if (res.shattered) {
          setLastSolvedRanked(ranked);
          if (auditObj) setLastAudit(auditObj);
          if (ranked) {
            synthFx.playShatter();
            setShatterSeq((s) => s + 1);
            const stepsCount = Object.keys(dag.nodes).length;
            const isPerfect = (auditObj?.score_20 ?? 0) === 20;
            onUpdateProgress(
              recordBossVictory(progressRef.current, meta?.technique || technique, stepsCount, usedReveal, isPerfect)
            );
          } else {
            synthFx.playSelect();
          }
          const nextDag = pushStep(dag, {
            astState: curAst,
            label: ranked
              ? overrideSignPassed
                ? 'Evaluate + Sign ✓'
                : 'Evaluate ✓'
              : strings.peekBannerTitle,
            note: res.note,
            noteKind: ranked ? 'ok' : 'info',
            shield: {
              code: 'READY',
              label: `✓ ${res.value}`,
              form_badge: `✓ ${res.value}`,
              form_status: 'resolved',
              form_summary: ranked ? res.note : strings.peekBannerTitle,
              is_indeterminate: false,
              is_ready: true,
              eval_value: res.value,
            },
            isSolved: true,
            solvedValue: res.latex,
          });
          setDag(nextDag);
          setFeedback({
            text: ranked ? res.note : `${strings.peekBannerTitle} — ${res.note}`,
            kind: ranked ? 'ok' : 'info',
          });
        } else {
          synthFx.playTrap();
          setFeedback({ text: res.note, kind: 'warn' });
        }
      } catch (err) {
        setFeedback({ text: err instanceof Error ? err.message : 'Evaluation failed', kind: 'warn' });
      } finally {
        setBusy(false);
      }
    },
    [dag, curAst, progress, onUpdateProgress, meta?.technique, technique, usedReveal, lang, signStudyPassed, strings.peekBannerTitle]
  );

  const handleEvaluate = useCallback(async () => {
    if (!dag || !curAst) return;
    setBusy(true);
    try {
      const pathSteps = getPathToNode(dag).map((n) => ({
        label: n.label,
        guards: n.domainGuards,
        oracle: n.oracle,
      }));
      const tStr = targetSympyString(curAst);
      const audRes = await casRpc<{ ok: boolean; audit: ProofAuditResult }>('audit_proof', {
        steps: pathSteps,
        curr_ast: curAst.body,
        var_name: curAst.variable,
        target_str: tStr,
        direction: curAst.dir,
        initial_indet_code: rootNode?.shield?.code || '',
        sign_study_passed: signStudyPassed,
        squeeze_passed: squeezePassed,
        lang,
      });
      const audit = audRes.audit;
      setLastAudit(audit);

      if (progress.strictMode) {
        if (audit.needs_sign_study) {
          const sInfo = await casRpc<{ ok: boolean; signStudy: SignStudyInfo }>('sign_study_info', {
            ast: curAst.body,
            var_name: curAst.variable,
            target_str: tStr,
            direction: curAst.dir,
            lang,
          });
          setBusy(false);
          setSignStudyModal(sInfo.signStudy);
          return;
        }
        if (!audit.can_shatter_strict) {
          synthFx.playTrap();
          setBusy(false);
          setAuditModal(audit);
          setFeedback({ text: strings.auditBlockedNote, kind: 'trap' });
          return;
        }
      }
      await finalizeEvaluation(audit.can_shatter_strict, audit);
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Evaluation failed', kind: 'warn' });
      setBusy(false);
    }
  }, [dag, curAst, rootNode?.shield?.code, signStudyPassed, squeezePassed, lang, progress.strictMode, strings.auditBlockedNote, finalizeEvaluation]);

  const handleVerifySignStudy = useCallback(
    async (chosenDen: string, chosenFinal: string) => {
      if (!dag || !curAst) return { passed: false, note: 'No active limit.' };
      const tStr = targetSympyString(curAst);
      const res = await casRpc<{
        ok: boolean;
        passed: boolean;
        note: string;
        guard: string;
      }>('verify_sign_study', {
        ast: curAst.body,
        var_name: curAst.variable,
        target_str: tStr,
        direction: curAst.dir,
        chosen_den: chosenDen,
        chosen_final: chosenFinal,
        lang,
      });
      if (res.passed) {
        setSignStudyPassed(true);
        setSignStudyModal(null);
        const pathSteps = getPathToNode(dag).map((n) => ({
          label: n.label,
          guards: res.guard ? [...n.domainGuards, res.guard] : n.domainGuards,
          oracle: n.oracle,
        }));
        const audRes = await casRpc<{ ok: boolean; audit: ProofAuditResult }>('audit_proof', {
          steps: pathSteps,
          curr_ast: curAst.body,
          var_name: curAst.variable,
          target_str: tStr,
          direction: curAst.dir,
          initial_indet_code: rootNode?.shield?.code || '',
          sign_study_passed: true,
          squeeze_passed: squeezePassed,
          lang,
        });
        await finalizeEvaluation(true, audRes.audit, true);
      } else {
        synthFx.playTrap();
        onUpdateProgress(recordTrapCaught(progressRef.current, meta?.technique || technique));
      }
      return { passed: res.passed, note: res.note };
    },
    [dag, curAst, lang, rootNode?.shield?.code, squeezePassed, finalizeEvaluation, onUpdateProgress, progress, meta?.technique, technique]
  );

  const handleVerifySqueeze = useCallback(async () => {
    if (!dag || !curAst) return;
    setBusy(true);
    try {
      const res = await casRpc<{
        ok: boolean;
        valid_inequality: boolean;
        shattered: boolean;
        lim_lower: string;
        lim_upper: string;
        limit_value: string;
        note: string;
      }>('verify_squeeze', {
        curr_ast: curAst.body,
        lower_raw: lowerRaw,
        upper_raw: upperRaw,
        var_name: curAst.variable,
        target_str: targetSympyString(curAst),
        direction: curAst.dir,
        lang,
      });
      setSqueezeResult(res);
      if (res.shattered) {
        setSqueezePassed(true);
        setLastSolvedRanked(true);
        synthFx.playShatter();
        setShatterSeq((s) => s + 1);
        onUpdateProgress(recordBossVictory(progressRef.current, meta?.technique || technique, Object.keys(dag.nodes).length, usedReveal, true));
        setDag(
          pushStep(dag, {
            astState: curAst,
            label: 'Squeeze ✓',
            note: res.note,
            noteKind: 'ok',
            isSolved: true,
            solvedValue: res.limit_value,
          })
        );
        setFeedback({ text: res.note, kind: 'ok' });
      } else {
        synthFx.playTrap();
        setFeedback({ text: res.note, kind: 'trap' });
      }
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Squeeze check failed', kind: 'warn' });
    } finally {
      setBusy(false);
    }
  }, [dag, curAst, lowerRaw, upperRaw, progress, onUpdateProgress, meta?.technique, technique, usedReveal, lang]);

  const handleRequestReveal = useCallback(async () => {
    if (!curAst) return;
    setUsedReveal(true);
    try {
      const res = await casRpc<{
        ok: boolean;
        answer_latex: string;
        trap_alert: string;
        expected_tools: string[];
        steps: Array<{ title: string; explanation: string; latex: string }>;
      }>('reveal_solution', {
        seed: meta?.seed || 'CUSTOM',
        ast: curAst.body,
        var_name: curAst.variable,
        target_str: targetSympyString(curAst),
        direction: curAst.dir,
        lang,
      });
      setRevealData(res);
    } catch {
      // ignore
    }
  }, [curAst, meta?.seed, lang]);

  const handleReplay = useCallback(() => {
    if (!dag) return;
    clearReplayTimers();
    const ids: string[] = [];
    let c: string | null = dag.currentId;
    while (c) {
      ids.unshift(c);
      c = dag.nodes[c]?.parentId ?? null;
    }
    if (ids.length <= 1) return;
    ids.forEach((id, i) => {
      const tid = window.setTimeout(() => {
        setDag((prev) => (prev ? jumpToNode(prev, id) : prev));
      }, i * 520);
      replayTimersRef.current.push(tid);
    });
  }, [dag, clearReplayTimers]);

  // Global Desktop Keyboard Shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedId(null);
        setPairIds([]);
        setShowCustomModal(false);
        setShowMastery(false);
        setShowSeedModal(false);
        setShowShortcuts(false);
        setShowUpdateModal(false);
        setSignStudyModal(null);
        setAuditModal(null);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        setDag((d) => (d ? undoDag(d) : d));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        setDag((d) => (d ? redoDag(d) : d));
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        void handleEvaluate();
        return;
      }
      const k = e.key.toLowerCase();
      if (k === '?') setShowShortcuts((v) => !v);
      else if (k === 'c') void handleGlobalAction('cancel', 'whole', '');
      else if (k === 'f') setExternalPopover({ kind: 'factor' });
      else if (k === 'k') setExternalPopover({ kind: 'conj2' });
      else if (k === 'm') setExternalPopover({ kind: 'mul_div' });
      else if (k === 'p') setExternalPopover({ kind: 'add_sub' });
      else if (k === 't') setExternalPopover({ kind: 'subst' });
      else if (k === 'r') void startSession(technique, difficulty);
      else if (k === 'arrowleft' && selectedId) void handleNodeAction(selectedId, 'commute_left');
      else if (k === 'arrowright' && selectedId) void handleNodeAction(selectedId, 'commute_right');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleEvaluate, handleGlobalAction, handleNodeAction, selectedId, startSession, technique, difficulty]);

  const handleApplyFreeStep = useCallback(
    async (rawExpr: string) => {
      if (!curAst) return;
      try {
        const parsed = await casRpc<{ ok: boolean; ast: Expr }>('parse_expr', {
          raw: rawExpr,
          var_name: curAst.variable,
        });
        await commitLocalAst(parsed.ast, `= ${rawExpr.slice(0, 22)}`, [], curAst.body, parsed.ast);
      } catch (err) {
        setFeedback({ text: err instanceof Error ? err.message : 'Invalid expression', kind: 'warn' });
      }
    },
    [curAst, commitLocalAst]
  );

  const handleReplaceNodeExpr = useCallback(
    async (nodeId: string, rawExpr: string) => {
      if (!curAst) return;
      const target = findById(curAst.body, nodeId);
      if (!target) return;
      try {
        const parsed = await casRpc<{ ok: boolean; ast: Expr }>('parse_expr', {
          raw: rawExpr,
          var_name: curAst.variable,
        });
        const nextBody = replaceById(curAst.body, nodeId, parsed.ast);
        await commitLocalAst(nextBody, `✎ → ${rawExpr.slice(0, 18)}`, [], target, parsed.ast);
      } catch (err) {
        setFeedback({ text: err instanceof Error ? err.message : 'Invalid expression', kind: 'warn' });
      }
    },
    [curAst, commitLocalAst]
  );

  const handleSetSelection = useCallback((sid: string | null, pids: string[]) => {
    setSelectedId(sid);
    setPairIds(pids);
    if (sid) synthFx.playSelect();
  }, []);

  const handleToggleStrictMode = useCallback(() => {
    const next = { ...progressRef.current, strictMode: !progressRef.current.strictMode };
    saveProgress(next);
    onUpdateProgress(next);
  }, [onUpdateProgress]);

  const solvedValue = useMemo(() => (curNode?.isSolved ? curNode.solvedValue || '' : null), [curNode]);

  const handleLoadVaultItem = useCallback(
    (item: WataniyatBossItem) => {
      void loadCustomSession(item.expr_raw, item.var_name, item.point_raw, item.side, item.squeezeSuggested);
    },
    [loadCustomSession]
  );

  return (
    <div className="main-area">
      {/* Top Desktop Command Bar */}
      <header className="top-bar">
        <div className="top-group">
          <div className="app-title-pill">
            <strong>{strings.appName}</strong>
            <span style={{ fontSize: 10.5, color: 'var(--teal)', fontWeight: 700, padding: '2px 6px', background: 'var(--teal-soft)', borderRadius: 6 }}>
              LAB
            </span>
          </div>

          <select
            className="ctrl-select"
            value={technique}
            onChange={(e) => {
              const t = e.target.value;
              setTechnique(t);
              void startSession(t, difficulty);
            }}
            data-testid="technique-select"
          >
            {TECHNIQUE_ORDER.map((tid) => (
              <option key={tid} value={tid}>
                {strings.techniques[tid]}
              </option>
            ))}
          </select>

          <div className="diff-pills">
            {([1, 2, 3] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                className={`diff-pill ${difficulty === lv ? 'active' : ''}`}
                onClick={() => {
                  setDifficulty(lv);
                  void startSession(technique, lv);
                }}
              >
                L{lv}
              </button>
            ))}
          </div>

          <button type="button" className="ctrl-btn accent" onClick={() => void startSession(technique, difficulty)} data-testid="btn-new-boss">
            <RefreshCw size={13} />
            {strings.newRandom}
          </button>

          <button type="button" className="ctrl-btn" onClick={() => setShowCustomModal(true)} data-testid="btn-custom-limit">
            <FlaskConical size={13} color="var(--teal)" />
            {strings.customLimit}
          </button>

          <button type="button" className="ctrl-btn icon-only" onClick={() => setShowSeedModal(true)} title={strings.openSeed}>
            <Tag size={13} color="var(--amber)" />
          </button>
        </div>

        <div className="top-group">
          <button
            type="button"
            className={`ctrl-btn ${progress.strictMode ? 'active' : ''}`}
            style={progress.strictMode ? { borderColor: 'rgba(251,191,36,0.55)', color: 'var(--amber)', background: 'var(--amber-soft)' } : undefined}
            data-testid="btn-strict-toggle"
            onClick={() => {
              const next = { ...progress, strictMode: !progress.strictMode };
              saveProgress(next);
              onUpdateProgress(next);
            }}
            title={progress.strictMode ? strings.strictModeOn : strings.strictModeOff}
          >
            {progress.strictMode ? <ShieldCheck size={13} /> : <ShieldOff size={13} />}
            {progress.strictMode ? strings.strictModeOn : strings.strictModeOff}
          </button>

          <button
            type="button"
            className={`ctrl-btn ${progress.xrayEnabled ? 'active' : ''}`}
            onClick={() => {
              const next = { ...progress, xrayEnabled: !progress.xrayEnabled };
              saveProgress(next);
              onUpdateProgress(next);
            }}
            title={strings.xray}
          >
            <ScanEye size={13} />
            {strings.xray}
          </button>

          <button
            type="button"
            className="ctrl-btn icon-only"
            onClick={() => {
              const next = { ...progress, soundEnabled: !progress.soundEnabled };
              saveProgress(next);
              onUpdateProgress(next);
            }}
            title={strings.sound}
          >
            {progress.soundEnabled ? <Volume2 size={14} color="var(--teal)" /> : <VolumeX size={14} />}
          </button>

          <button type="button" className="ctrl-btn amber" onClick={() => setShowMastery(true)}>
            <Trophy size={13} />
            {progress.totalShattered}
          </button>

          <button
            type="button"
            className="ctrl-btn"
            style={{ fontSize: 11, fontWeight: 800, minWidth: 42, justifyContent: 'center' }}
            onClick={() => onChangeLang(lang === 'ar' ? 'en' : lang === 'en' ? 'fr' : 'ar')}
            data-testid="btn-lang-toggle"
          >
            {lang.toUpperCase()}
          </button>

          <button
            type="button"
            className="ctrl-btn icon-only"
            onClick={() => setShowUpdateModal(true)}
            title={strings.updateBtn}
            data-testid="btn-check-update"
            style={{ position: 'relative' }}
          >
            <Download size={14} color={hasUpdateBadge ? 'var(--green)' : undefined} />
            {hasUpdateBadge && (
              <span
                style={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  width: 7,
                  height: 7,
                  borderRadius: 99,
                  background: 'var(--green)',
                }}
              />
            )}
          </button>

          <button type="button" className="ctrl-btn icon-only" onClick={() => setShowShortcuts(true)} title={strings.shortcuts}>
            <Keyboard size={14} />
          </button>

          <button
            type="button"
            className="ctrl-btn icon-only"
            onClick={() => setShowRightPanel((v) => !v)}
            title={strings.microscope}
          >
            {showRightPanel ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          </button>
        </div>
      </header>

      {/* Boot / Loading State */}
      {bootError && !dag ? (
        <div className="loading-screen">
          <AlertTriangle size={34} color="var(--red)" />
          <strong>{strings.casOfflineError}</strong>
          <span style={{ fontSize: 12 }}>{bootError}</span>
          <button type="button" className="tool-btn teal" onClick={() => void startSession(technique, difficulty)}>
            {strings.retry}
          </button>
        </div>
      ) : !dag || !curAst ? (
        <div className="loading-screen">
          <div className="spinner" />
          <strong>{strings.casConnecting}</strong>
        </div>
      ) : (
        <div className={`limits-grid ${showRightPanel ? '' : 'no-right'}`}>
          {/* Left: Derivation Tree */}
          <DerivationTree
            dag={dag}
            justifications={lastAudit?.justifications ?? lastAudit?.justifications_ar ?? []}
            strings={strings}
            onUndo={() => {
              clearReplayTimers();
              setSignStudyPassed(false);
              setSqueezePassed(false);
              setDag((d) => (d ? undoDag(d) : d));
            }}
            onRedo={() => {
              clearReplayTimers();
              setSignStudyPassed(false);
              setSqueezePassed(false);
              setDag((d) => (d ? redoDag(d) : d));
            }}
            onReset={() => {
              clearReplayTimers();
              setSelectedId(null);
              setPairIds([]);
              setSignStudyPassed(false);
              setSqueezePassed(false);
              setLastAudit(null);
              setSqueezeResult(null);
              setDag((d) => (d ? createDag(d.nodes[d.rootId].astState, d.nodes[d.rootId].shield, meta?.seed || 'Start') : d));
            }}
            onJump={(id) => {
              clearReplayTimers();
              setSignStudyPassed(false);
              setSqueezePassed(false);
              setDag((d) => (d ? jumpToNode(d, id) : d));
            }}
            onForkFromRoot={() => {
              clearReplayTimers();
              setSelectedId(null);
              setPairIds([]);
              setSignStudyPassed(false);
              setSqueezePassed(false);
              setLastAudit(null);
              setDag((d) => (d ? forkFromRoot(d) : d));
            }}
            onReplay={handleReplay}
          />

          {/* Center: Boss Shield + MathStage + Feedback + ActionDock */}
          <main className="center-col">
            <BossShieldBar
              shield={curNode?.shield ?? null}
              oracle={curNode?.oracle ?? null}
              guards={curNode?.domainGuards ?? []}
              shatterSeq={shatterSeq}
              lang={lang}
              strings={strings}
            />

            <MathStage
              astState={curAst}
              shield={curNode?.shield ?? null}
              strictMode={progress.strictMode}
              lang={lang}
              selectedId={selectedId}
              pairIds={pairIds}
              xrayEnabled={progress.xrayEnabled}
              probes={probes}
              solvedValue={solvedValue}
              solvedScore20={lastSolvedRanked ? (lastAudit?.score_20 ?? null) : null}
              solvedRanked={lastSolvedRanked}
              slashEvent={slashEvent}
              strings={strings}
              onSelectNode={handleSelectNode}
              onSetSelection={handleSetSelection}
              onApplyDragMove={(dragId, t) => void handleDragMove(dragId, t)}
              onDragSandboxAction={(action, rawExpr) => void handleGlobalAction(action, 'whole', 'custom', { expr: rawExpr })}
              onApplyFreeStep={handleApplyFreeStep}
              onReplaceNodeExpr={handleReplaceNodeExpr}
              onGroupPair={() => void handleGroupPair()}
              onCancelPair={() => void handleCancelPair()}
              onContextAction={(nid, rule) => void handleNodeAction(nid, rule)}
              onToggleStrictMode={handleToggleStrictMode}
              onNextBoss={() => void startSession(technique, difficulty)}
              onForkAnotherWay={() => {
                clearReplayTimers();
                setSignStudyPassed(false);
                setSqueezePassed(false);
                setLastAudit(null);
                setDag((d) => (d ? forkFromRoot(d) : d));
              }}
            />

            {feedback && (
              <div className={`feedback-strip ${feedback.kind}`} data-testid="feedback-strip">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  {feedback.kind === 'ok' && <CheckCircle2 size={14} />}
                  {feedback.kind === 'trap' && <AlertTriangle size={14} />}
                  {feedback.kind === 'warn' && <AlertTriangle size={14} />}
                  {feedback.kind === 'info' && <Info size={14} />}
                  {feedback.text}
                </span>
                {meta?.seed && (
                  <span className="math-ltr" style={{ fontSize: 10.5, opacity: 0.7, fontFamily: 'var(--font-mono)' }}>
                    {meta.seed}
                  </span>
                )}
              </div>
            )}

            <ActionDock
              astState={curAst}
              selectedId={selectedId}
              pairIds={pairIds}
              options={options}
              busy={busy}
              strings={strings}
              onGlobalAction={(a, s, oid, p) => void handleGlobalAction(a, s, oid, p)}
              onNodeAction={(nid, rule, arg) => void handleNodeAction(nid, rule, arg)}
              onSmartMove={(did, t) => void handleDragMove(did, t)}
              onGroupPair={() => void handleGroupPair()}
              onCancelPair={() => void handleCancelPair()}
              onClearSelection={() => {
                setSelectedId(null);
                setPairIds([]);
              }}
              onEvaluate={() => void handleEvaluate()}
              externalPopover={externalPopover}
              onExternalPopoverConsumed={() => setExternalPopover(null)}
            />
          </main>

          {/* Right: Live Microscope / Squeeze / Boss Vault */}
          {showRightPanel && (
            <MicroscopePanel
              data={microscope}
              varName={curAst.variable}
              meta={meta}
              lang={lang}
              strings={strings}
              lowerRaw={lowerRaw}
              upperRaw={upperRaw}
              squeezeResult={squeezeResult}
              revealData={revealData}
              onChangeLower={setLowerRaw}
              onChangeUpper={setUpperRaw}
              onVerifySqueeze={() => void handleVerifySqueeze()}
              onLoadVaultItem={handleLoadVaultItem}
              onRequestReveal={() => void handleRequestReveal()}
              activeTab={rightTab}
              onTabChange={setRightTab}
            />
          )}
        </div>
      )}

      {/* Custom Limit Studio Modal */}
      {showCustomModal && (
        <CustomLimitModal
          strings={strings}
          onClose={() => setShowCustomModal(false)}
          onLoad={(e, v, p, s) => void loadCustomSession(e, v, p, s)}
          onSave={(title, expr_raw, var_name, point_raw, side) => {
            onUpdateProgress(saveCustomLimitToVault(progress, { title, expr_raw, var_name, point_raw, side }));
            setFeedback({ text: `Saved "${title}" to vault ✓`, kind: 'ok' });
          }}
        />
      )}

      {/* Mastery & Saved Vault Modal */}
      {showMastery && (
        <MasteryDrawer
          progress={progress}
          strings={strings}
          onClose={() => setShowMastery(false)}
          onLoadCustom={(c: SavedCustomLimit) => void loadCustomSession(c.expr_raw, c.var_name, c.point_raw, c.side)}
          onDeleteCustom={(id) => onUpdateProgress(deleteCustomLimit(progress, id))}
        />
      )}

      {/* v1.1 Sign Study Modal (k/0±) */}
      {signStudyModal && (
        <SignStudyModal
          info={signStudyModal}
          strings={strings}
          onClose={() => setSignStudyModal(null)}
          onVerify={handleVerifySignStudy}
        />
      )}

      {/* v1.1 Proof Audit Modal (Strict Mode Gate) */}
      {auditModal && (
        <ProofAuditModal
          audit={auditModal}
          strings={strings}
          onClose={() => setAuditModal(null)}
          onFreePeek={() => void finalizeEvaluation(false, auditModal)}
          onOpenSqueeze={() => {
            setShowRightPanel(true);
            setRightTab('squeeze');
          }}
        />
      )}

      {/* Seed Modal */}
      {showSeedModal && (
        <div className="modal-backdrop" onClick={() => setShowSeedModal(false)}>
          <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Tag size={17} color="var(--amber)" />
                {strings.openSeed}
              </div>
              <button type="button" className="ctrl-btn icon-only" onClick={() => setShowSeedModal(false)}>
                <X size={15} />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              className="field-input math-input"
              placeholder={strings.seedPlaceholder}
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && seedInput.trim()) {
                  void startSession(technique, difficulty, seedInput.trim());
                  setShowSeedModal(false);
                }
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button type="button" className="ctrl-btn" onClick={() => setShowSeedModal(false)}>
                {strings.cancel}
              </button>
              <button
                type="button"
                className="tool-btn green"
                disabled={!seedInput.trim()}
                onClick={() => {
                  void startSession(technique, difficulty, seedInput.trim());
                  setShowSeedModal(false);
                }}
              >
                {strings.loadSeed}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Update Modal (Native Tauri Updater / Portable Updater / GitHub Fallback) */}
      {showUpdateModal && (
        <UpdateModal
          strings={strings}
          onClose={() => setShowUpdateModal(false)}
          onUpdateDetected={setHasUpdateBadge}
        />
      )}

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div className="modal-backdrop" onClick={() => setShowShortcuts(false)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">
                <Keyboard size={17} color="var(--teal)" />
                {strings.shortcuts}
              </div>
              <button type="button" className="ctrl-btn icon-only" onClick={() => setShowShortcuts(false)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
              {[
                ['Ctrl+Z / Ctrl+Y', strings.undo + ' / ' + strings.redo],
                ['Enter', strings.evaluate],
                ['C', strings.cancelCommon],
                ['F', strings.factor],
                ['K', strings.conj2],
                ['M', strings.mulDiv],
                ['P', strings.addSub],
                ['T', strings.subst],
                ['R', strings.newRandom],
                ['← / →', 'Commute Node'],
                ['Ctrl+Click', 'Multi-Select Pair'],
                ['Right-Click', 'Surgical Menu'],
              ].map(([k, desc]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-card)', padding: '6px 9px', borderRadius: 8 }}>
                  <span style={{ color: 'var(--text-sec)' }}>{desc}</span>
                  <span className="kbd">{k}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
