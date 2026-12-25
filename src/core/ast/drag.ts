import { toCleanKaTeX, toPlainText } from './katex';
import {
  breadcrumbsTo,
  cancelAcrossFrac,
  copyWithFreshIds,
  findById,
  replaceById,
  splitFraction,
} from './ops';
import {
  flipSign,
  nextAstId,
  type AddNode,
  type BreadcrumbItem,
  type DragDropTarget,
  type Expr,
  type MulNode,
  type RootNode,
  type SignedTerm,
} from './types';

function containsVar(e: Expr): boolean {
  switch (e.type) {
    case 'Sym':
      return e.name === 'x' || e.name === 'n' || e.name === 't';
    case 'Neg':
      return containsVar(e.child);
    case 'Add':
      return e.terms.some((t) => containsVar(t.expr));
    case 'Mul':
      return e.factors.some(containsVar);
    case 'Frac':
      return containsVar(e.num) || containsVar(e.den);
    case 'Pow':
      return containsVar(e.base) || containsVar(e.exp);
    case 'Root':
      return containsVar(e.radicand);
    case 'Func':
      return e.args.some(containsVar);
    case 'Group':
      return containsVar(e.inner);
    default:
      return false;
  }
}

function isEvenRoot(r: RootNode): boolean {
  if (!r.index) return true;
  if (r.index.type !== 'Num') return true;
  const n = parseInt(r.index.value, 10);
  return Number.isNaN(n) || n % 2 === 0;
}

function previewOf(full: Expr, focusId: string): string {
  const sub = findById(full, focusId) ?? full;
  const tex = toCleanKaTeX(sub);
  return tex.length <= 72 ? tex : toCleanKaTeX(full).slice(0, 72);
}

function collectFactorCandidates(side: Expr): Expr[] {
  const res: Expr[] = [side];
  if (side.type === 'Mul') {
    for (const f of side.factors) {
      res.push(f);
      if (f.type === 'Group') res.push(f.inner);
    }
  }
  const seen = new Set<string>();
  return res.filter((e) => {
    if (seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  });
}

function findEnclosingAddTerm(chain: BreadcrumbItem[]): { add: AddNode; termIdx: number } | null {
  for (let i = chain.length - 2; i >= 0; i--) {
    const node = chain[i].expr;
    if (node.type !== 'Add') continue;
    const child = chain[i + 1].expr;
    const tIdx = node.terms.findIndex((t) => t.expr.id === child.id);
    if (tIdx !== -1) return { add: node, termIdx: tIdx };
  }
  return null;
}

function mergeFractions(root: Expr, add: AddNode, fromIdx: number, toIdx: number): Expr | null {
  const aTerm = add.terms[fromIdx];
  const bTerm = add.terms[toIdx];
  if (aTerm.expr.type !== 'Frac' || bTerm.expr.type !== 'Frac') return null;
  if (toCleanKaTeX(aTerm.expr.den) !== toCleanKaTeX(bTerm.expr.den)) return null;

  const numTerms: SignedTerm[] = [];
  const pushTerms = (sign: 'PLUS' | 'MINUS', nExpr: Expr) => {
    const inner = nExpr.type === 'Group' ? nExpr.inner : nExpr;
    if (inner.type === 'Add') {
      for (const st of inner.terms) {
        numTerms.push({
          id: nextAstId('t'),
          sign: sign === 'MINUS' ? flipSign(st.sign) : st.sign,
          expr: st.expr,
        });
      }
    } else {
      numTerms.push({ id: nextAstId('t'), sign, expr: inner });
    }
  };
  pushTerms(bTerm.sign, bTerm.expr.num);
  pushTerms(aTerm.sign, aTerm.expr.num);

  const mergedFrac: Expr = {
    type: 'Frac',
    id: nextAstId('fr'),
    num: {
      type: 'Add',
      id: nextAstId('add'),
      terms: numTerms,
      originIds: [aTerm.expr.num.id, bTerm.expr.num.id],
    },
    den: copyWithFreshIds(bTerm.expr.den, 'd'),
    originIds: [aTerm.expr.id, bTerm.expr.id],
  };

  const rem = [...add.terms];
  const hi = Math.max(fromIdx, toIdx);
  const lo = Math.min(fromIdx, toIdx);
  rem[toIdx] = { id: nextAstId('t'), sign: 'PLUS', expr: mergedFrac };
  rem.splice(fromIdx === hi ? hi : lo, 1);
  const newNode: Expr = rem.length === 1 && rem[0].sign === 'PLUS' ? rem[0].expr : { ...add, terms: rem };
  return replaceById(root, add.id, newNode);
}

function distributeFactorIntoAdd(root: Expr, mul: MulNode, facIdx: number, grpIdx: number): Expr | null {
  const fac = mul.factors[facIdx];
  const grp = mul.factors[grpIdx];
  const add = grp.type === 'Group' ? grp.inner : grp;
  if (add.type !== 'Add') return null;

  const newTerms: SignedTerm[] = add.terms.map((st) => ({
    id: nextAstId('t'),
    sign: st.sign,
    expr: {
      type: 'Mul',
      id: nextAstId('m'),
      factors: [copyWithFreshIds(fac, 'f'), st.expr],
      implicit: !(fac.type === 'Num' && st.expr.type === 'Num'),
      originIds: [fac.id, st.expr.id],
    },
  }));
  const distAdd: Expr = {
    type: 'Add',
    id: nextAstId('add'),
    terms: newTerms,
    originIds: [fac.id, grp.id],
  };
  const remaining = mul.factors.filter((_, i) => i !== facIdx && i !== grpIdx);
  const result: Expr =
    remaining.length === 0
      ? distAdd
      : { ...mul, factors: [...remaining, { type: 'Group', id: nextAstId('grp'), inner: distAdd }] };
  return replaceById(root, mul.id, result);
}

function divideTermByPivot(termExpr: Expr, pivot: Expr): { expr: Expr; clean: boolean } {
  if (toCleanKaTeX(termExpr) === toCleanKaTeX(pivot)) {
    return { expr: { type: 'Num', id: nextAstId('n'), value: '1', originIds: [termExpr.id] }, clean: true };
  }

  const tbBase = termExpr.type === 'Pow' && termExpr.exp.type === 'Num' ? termExpr.base : termExpr;
  const tbExp = termExpr.type === 'Pow' && termExpr.exp.type === 'Num' ? parseInt(termExpr.exp.value, 10) || 1 : 1;
  const pbBase = pivot.type === 'Pow' && pivot.exp.type === 'Num' ? pivot.base : pivot;
  const pbExp = pivot.type === 'Pow' && pivot.exp.type === 'Num' ? parseInt(pivot.exp.value, 10) || 1 : 1;

  if (toCleanKaTeX(tbBase) === toCleanKaTeX(pbBase)) {
    const rem = tbExp - pbExp;
    if (rem === 0) return { expr: { type: 'Num', id: nextAstId('n'), value: '1', originIds: [termExpr.id] }, clean: true };
    if (rem === 1) return { expr: copyWithFreshIds(tbBase, 'q'), clean: true };
    if (rem > 1) {
      return {
        expr: {
          type: 'Pow',
          id: nextAstId('p'),
          base: copyWithFreshIds(tbBase, 'q'),
          exp: { type: 'Num', id: nextAstId('n'), value: String(rem) },
        },
        clean: true,
      };
    }
    return {
      expr: {
        type: 'Frac',
        id: nextAstId('fr'),
        num: { type: 'Num', id: nextAstId('n'), value: '1' },
        den:
          -rem === 1
            ? copyWithFreshIds(tbBase, 'q')
            : {
                type: 'Pow',
                id: nextAstId('p'),
                base: copyWithFreshIds(tbBase, 'q'),
                exp: { type: 'Num', id: nextAstId('n'), value: String(-rem) },
              },
      },
      clean: false,
    };
  }

  if (termExpr.type === 'Mul') {
    const facs = [...termExpr.factors];
    for (let i = 0; i < facs.length; i++) {
      const { expr: q, clean } = divideTermByPivot(facs[i], pivot);
      if (clean) {
        if (q.type === 'Num' && q.value === '1') facs.splice(i, 1);
        else facs[i] = q;
        const out: Expr =
          facs.length === 0 ? { type: 'Num', id: nextAstId('n'), value: '1' } : facs.length === 1 ? facs[0] : { ...termExpr, factors: facs };
        return { expr: out, clean: true };
      }
    }
  }

  return {
    expr: {
      type: 'Frac',
      id: nextAstId('fr'),
      num: copyWithFreshIds(termExpr, 'q'),
      den: copyWithFreshIds(pivot, 'd'),
      originIds: [termExpr.id, pivot.id],
    },
    clean: false,
  };
}

function factorOutOfAdd(root: Expr, add: AddNode, pivot: Expr): { expr: Expr; forced: boolean } | null {
  if (pivot.type === 'Num' && (pivot.value === '0' || pivot.value === '1')) return null;
  let anyForced = false;
  const newTerms: SignedTerm[] = add.terms.map((st) => {
    const { expr: q, clean } = divideTermByPivot(st.expr, pivot);
    if (!clean) anyForced = true;
    return { id: nextAstId('t'), sign: st.sign, expr: q };
  });
  const factored: Expr = {
    type: 'Mul',
    id: nextAstId('m'),
    factors: [
      copyWithFreshIds(pivot, 'pf'),
      {
        type: 'Group',
        id: nextAstId('grp'),
        inner: { type: 'Add', id: nextAstId('add'), terms: newTerms, originIds: [add.id] },
      },
    ],
    implicit: true,
    originIds: [pivot.id, add.id],
  };
  return { expr: replaceById(root, add.id, factored), forced: anyForced };
}

function extractFromRoot(root: Expr, rootNode: RootNode, dragged: Expr): { expr: Expr; guard?: string } | null {
  const k = rootNode.index ? (rootNode.index.type === 'Num' ? parseInt(rootNode.index.value, 10) : 2) : 2;
  if (!k || k < 2) return null;
  if (dragged.type !== 'Pow' || dragged.exp.type !== 'Num') return null;
  const eVal = parseInt(dragged.exp.value, 10);
  if (!eVal || eVal < k || eVal % k !== 0) return null;
  const outE = eVal / k;
  const outerBase: Expr =
    outE === 1
      ? dragged.base
      : { type: 'Pow', id: nextAstId('p'), base: dragged.base, exp: { type: 'Num', id: nextAstId('n'), value: String(outE) } };

  const rad = rootNode.radicand;
  const newRad: Expr =
    rad.type === 'Add'
      ? {
          type: 'Add',
          id: nextAstId('add'),
          terms: rad.terms.map((st) => ({
            id: nextAstId('t'),
            sign: st.sign,
            expr: divideTermByPivot(st.expr, dragged).expr,
          })),
          originIds: [rad.id],
        }
      : divideTermByPivot(rad, dragged).expr;

  const even = k % 2 === 0;
  const outerNode: Expr = even
    ? { type: 'Func', id: nextAstId('fn'), name: 'abs', args: [copyWithFreshIds(outerBase, 'ab')], originIds: [dragged.id] }
    : copyWithFreshIds(outerBase, 'rt');

  const result: Expr = {
    type: 'Mul',
    id: nextAstId('m'),
    factors: [outerNode, { ...rootNode, id: nextAstId('rt'), radicand: newRad, originIds: [rootNode.id] }],
    implicit: true,
    originIds: [rootNode.id, dragged.id],
  };
  return {
    expr: replaceById(root, rootNode.id, result),
    guard: even ? `even root ⇒ |${toPlainText(outerBase)}|` : undefined,
  };
}

/** Compute all legal tactile sculpting drop targets for dragId (<3ms, 100% pure TS). */
export function computeDropTargets(root: Expr, dragId: string): DragDropTarget[] {
  const dragged = findById(root, dragId);
  if (!dragged) return [];
  const chain = breadcrumbsTo(root, dragId);
  const parent = chain.length >= 2 ? chain[chain.length - 2].expr : null;
  const out = new Map<string, DragDropTarget>();

  const put = (t: DragDropTarget) => {
    const key = `${t.targetId}::${t.action}`;
    if (t.targetId !== dragId && !out.has(key)) {
      out.set(key, t);
    }
  };

  // 1) COMMUTE + 6) MERGE_FRAC inside enclosing Add
  if (parent && parent.type === 'Add') {
    const fromIdx = parent.terms.findIndex((t) => t.expr.id === dragId);
    if (fromIdx !== -1) {
      parent.terms.forEach((sib, toIdx) => {
        if (toIdx === fromIdx) return;
        if (dragged.type === 'Frac' && sib.expr.type === 'Frac' && toCleanKaTeX(dragged.den) === toCleanKaTeX(sib.expr.den)) {
          const merged = mergeFractions(root, parent, fromIdx, toIdx);
          if (merged) {
            put({
              targetId: sib.expr.id,
              action: 'MERGE_FRAC',
              previewLatex: previewOf(merged, parent.id),
              badge: 'Merge Frac',
              resultExpr: merged,
            });
            return;
          }
        }
        const mut = [...parent.terms];
        const [moving] = mut.splice(fromIdx, 1);
        mut.splice(toIdx, 0, moving);
        const commuted = replaceById(root, parent.id, { ...parent, terms: mut });
        put({
          targetId: sib.expr.id,
          action: 'COMMUTE',
          previewLatex: previewOf(commuted, parent.id),
          badge: toIdx < fromIdx ? 'Move ←' : 'Move →',
          resultExpr: commuted,
        });
      });
    }
  }

  // 3) FACTOR / FORCED_FACTOR inside Add
  const addPair = findEnclosingAddTerm(chain);
  if (addPair && dragged.type !== 'Add' && !(dragged.type === 'Num' && dragged.value === '1')) {
    addPair.add.terms.forEach((sib, otherIdx) => {
      if (otherIdx === addPair.termIdx) return;
      const res = factorOutOfAdd(root, addPair.add, dragged);
      if (res) {
        put({
          targetId: sib.expr.id,
          action: res.forced ? 'FORCED_FACTOR' : 'FACTOR',
          previewLatex: previewOf(res.expr, addPair.add.id),
          badge: res.forced ? `Forced Factor ${toPlainText(dragged)}` : `Factor out ${toPlainText(dragged)}`,
          resultExpr: res.expr,
          guard: res.forced && containsVar(dragged) ? `${toPlainText(dragged)}≠0` : undefined,
        });
      }
    });
  }

  // 4) DISTRIBUTE + 1) COMMUTE inside Mul
  if (parent && parent.type === 'Mul') {
    const fromIdx = parent.factors.findIndex((f) => f.id === dragId);
    if (fromIdx !== -1) {
      parent.factors.forEach((sib, toIdx) => {
        if (toIdx === fromIdx) return;
        const innerAdd = sib.type === 'Group' ? sib.inner : sib;
        if (innerAdd.type === 'Add' && dragged.type !== 'Add') {
          const dist = distributeFactorIntoAdd(root, parent, fromIdx, toIdx);
          if (dist) {
            put({
              targetId: sib.id,
              action: 'DISTRIBUTE',
              previewLatex: previewOf(dist, parent.id),
              badge: `Distribute ${toPlainText(dragged)}`,
              resultExpr: dist,
            });
            return;
          }
        }
        const mut = [...parent.factors];
        const [mv] = mut.splice(fromIdx, 1);
        mut.splice(toIdx, 0, mv);
        const comm = replaceById(root, parent.id, { ...parent, factors: mut });
        put({
          targetId: sib.id,
          action: 'COMMUTE',
          previewLatex: previewOf(comm, parent.id),
          badge: 'Swap',
          resultExpr: comm,
        });
      });
    }
  }

  // 2) CANCEL across Frac
  for (const item of chain) {
    if (item.expr.type !== 'Frac') continue;
    const frac = item.expr;
    const inNum = findById(frac.num, dragId) !== null;
    const inDen = findById(frac.den, dragId) !== null;
    const otherSide = inNum ? frac.den : inDen ? frac.num : null;
    if (!otherSide) continue;
    for (const cand of collectFactorCandidates(otherSide)) {
      const cancelled = cancelAcrossFrac(root, dragId, cand.id);
      if (cancelled) {
        put({
          targetId: cand.id,
          action: 'CANCEL',
          previewLatex: previewOf(cancelled.expr, frac.id),
          badge: `Cancel ${toPlainText(dragged.type === 'Pow' ? dragged.base : dragged)}`,
          resultExpr: cancelled.expr,
          guard: cancelled.guard,
        });
      }
    }
  }

  // 5) SPLIT_FRAC
  chain.forEach((item, idx) => {
    if (item.expr.type !== 'Frac' || idx >= chain.length - 1) return;
    const frac = item.expr;
    const numAdd = frac.num.type === 'Group' ? frac.num.inner : frac.num;
    if (numAdd.type !== 'Add') return;
    const inNumAdd = numAdd.terms.some((t) => t.expr.id === dragId || findById(t.expr, dragId) !== null);
    if (!inNumAdd) return;
    const split = splitFraction(root, frac.id);
    if (split) {
      put({
        targetId: frac.id,
        action: 'SPLIT_FRAC',
        previewLatex: previewOf(split, frac.id),
        badge: 'Split Fraction',
        resultExpr: split,
      });
    }
  });

  // 7) ROOT_EXTRACT
  chain.forEach((item, idx) => {
    if (item.expr.type !== 'Root' || idx >= chain.length - 1) return;
    const rootNode = item.expr;
    const ext = extractFromRoot(root, rootNode, dragged);
    if (ext) {
      put({
        targetId: rootNode.id,
        action: 'ROOT_EXTRACT',
        previewLatex: previewOf(ext.expr, rootNode.id),
        badge: isEvenRoot(rootNode) ? 'Extract |…| from √' : 'Extract from ∛',
        resultExpr: ext.expr,
        guard: ext.guard,
      });
    }
  });

  return Array.from(out.values());
}
