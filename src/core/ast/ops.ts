import { toCleanKaTeX, toPlainText } from './katex';
import { flipSign, nextAstId, type BreadcrumbItem, type Expr, type SignedTerm } from './types';

export function copyWithFreshIds(expr: Expr, prefix = 'c'): Expr {
  switch (expr.type) {
    case 'Num':
      return { ...expr, id: nextAstId(prefix) };
    case 'Sym':
      return { ...expr, id: nextAstId(prefix) };
    case 'Neg':
      return { ...expr, id: nextAstId(prefix), child: copyWithFreshIds(expr.child, prefix) };
    case 'Add':
      return {
        ...expr,
        id: nextAstId(prefix),
        terms: expr.terms.map((st) => ({
          id: nextAstId('t'),
          sign: st.sign,
          expr: copyWithFreshIds(st.expr, prefix),
        })),
      };
    case 'Mul':
      return { ...expr, id: nextAstId(prefix), factors: expr.factors.map((f) => copyWithFreshIds(f, prefix)) };
    case 'Frac':
      return {
        ...expr,
        id: nextAstId(prefix),
        num: copyWithFreshIds(expr.num, prefix),
        den: copyWithFreshIds(expr.den, prefix),
      };
    case 'Pow':
      return {
        ...expr,
        id: nextAstId(prefix),
        base: copyWithFreshIds(expr.base, prefix),
        exp: copyWithFreshIds(expr.exp, prefix),
      };
    case 'Root':
      return {
        ...expr,
        id: nextAstId(prefix),
        radicand: copyWithFreshIds(expr.radicand, prefix),
        index: expr.index ? copyWithFreshIds(expr.index, prefix) : null,
      };
    case 'Func':
      return { ...expr, id: nextAstId(prefix), args: expr.args.map((a) => copyWithFreshIds(a, prefix)) };
    case 'Group':
      return { ...expr, id: nextAstId(prefix), inner: copyWithFreshIds(expr.inner, prefix) };
  }
}

export function findById(root: Expr, targetId: string): Expr | null {
  if (root.id === targetId) return root;
  switch (root.type) {
    case 'Neg':
      return findById(root.child, targetId);
    case 'Add':
      for (const st of root.terms) {
        const hit = findById(st.expr, targetId);
        if (hit) return hit;
      }
      return null;
    case 'Mul':
      for (const f of root.factors) {
        const hit = findById(f, targetId);
        if (hit) return hit;
      }
      return null;
    case 'Frac':
      return findById(root.num, targetId) ?? findById(root.den, targetId);
    case 'Pow':
      return findById(root.base, targetId) ?? findById(root.exp, targetId);
    case 'Root':
      return findById(root.radicand, targetId) ?? (root.index ? findById(root.index, targetId) : null);
    case 'Func':
      for (const a of root.args) {
        const hit = findById(a, targetId);
        if (hit) return hit;
      }
      return null;
    case 'Group':
      return findById(root.inner, targetId);
    default:
      return null;
  }
}

function shortChipLabel(e: Expr): string {
  const full = toPlainText(e);
  if (full.length <= 16) return full;
  switch (e.type) {
    case 'Frac':
      return 'Frac';
    case 'Add':
      return 'Sum';
    case 'Mul':
      return 'Prod';
    case 'Root':
      return '√…';
    case 'Func':
      return `${e.name}(…)`;
    case 'Group':
      return '(…)';
    default:
      return `${full.slice(0, 13)}…`;
  }
}

export function breadcrumbsTo(root: Expr, targetId: string): BreadcrumbItem[] {
  const acc: BreadcrumbItem[] = [];
  function dfs(node: Expr, roleLabel?: string): boolean {
    acc.push({ id: node.id, label: roleLabel ?? shortChipLabel(node), expr: node });
    if (node.id === targetId) return true;
    let found = false;
    switch (node.type) {
      case 'Neg':
        found = dfs(node.child);
        break;
      case 'Add':
        found = node.terms.some((t) => dfs(t.expr));
        break;
      case 'Mul':
        found = node.factors.some((f) => dfs(f));
        break;
      case 'Frac':
        found = dfs(node.num, 'Num') || dfs(node.den, 'Den');
        break;
      case 'Pow':
        found = dfs(node.base, 'Base') || dfs(node.exp, 'Exp');
        break;
      case 'Root':
        found = dfs(node.radicand) || (node.index !== null && dfs(node.index, 'Idx'));
        break;
      case 'Func':
        found = node.args.some((a) => dfs(a));
        break;
      case 'Group':
        found = dfs(node.inner);
        break;
      default:
        found = false;
    }
    if (!found) acc.pop();
    return found;
  }
  dfs(root, root.type === 'Frac' ? 'Frac' : undefined);
  return acc;
}

export function findParent(root: Expr, targetId: string): Expr | null {
  const chain = breadcrumbsTo(root, targetId);
  return chain.length >= 2 ? chain[chain.length - 2].expr : null;
}

/** Step one level UP from the currently selected node to its enclosing expression. */
export function expandSelectionId(root: Expr, currentId: string): string {
  const chain = breadcrumbsTo(root, currentId);
  if (chain.length <= 1) return root.id;
  return chain[chain.length - 2].id;
}

/** Step one level DOWN to the primary child expression of the currently selected node. */
export function shrinkSelectionId(root: Expr, currentId: string): string | null {
  const node = findById(root, currentId);
  if (!node) return null;
  switch (node.type) {
    case 'Neg':
      return node.child.id;
    case 'Group':
      return node.inner.id;
    case 'Add':
      return node.terms[0]?.expr.id ?? null;
    case 'Mul':
      return node.factors[0]?.id ?? null;
    case 'Frac':
      return node.num.id;
    case 'Pow':
      return node.base.id;
    case 'Root':
      return node.radicand.id;
    case 'Func':
      return node.args[0]?.id ?? null;
    default:
      return null;
  }
}

/** Return the smallest enclosing expression node containing all given IDs. */
export function findLowestCommonAncestor(root: Expr, ids: string[]): Expr | null {
  if (ids.length === 0) return null;
  const chains = ids.map((id) => breadcrumbsTo(root, id)).filter((c) => c.length > 0);
  if (chains.length === 0) return null;
  let lca: Expr = chains[0][0].expr;
  const minLen = Math.min(...chains.map((c) => c.length));
  for (let i = 0; i < minLen; i++) {
    const id = chains[0][i].id;
    if (chains.every((c) => c[i].id === id)) {
      lca = chains[0][i].expr;
    } else {
      break;
    }
  }
  return lca;
}

/**
 * Resolve a pair of clicked IDs into either:
 * - all contiguous sibling terms/factors when they share an Add/Mul parent, or
 * - their lowest common ancestor expression otherwise.
 */
export function selectExpressionRange(
  root: Expr,
  startId: string,
  endId: string
): { mode: 'group' | 'node'; selectedId: string; pairIds: string[] } {
  if (startId === endId) {
    return { mode: 'node', selectedId: startId, pairIds: [] };
  }
  const chainA = breadcrumbsTo(root, startId);
  const chainB = breadcrumbsTo(root, endId);
  const lca = findLowestCommonAncestor(root, [startId, endId]);
  if (!lca) return { mode: 'node', selectedId: endId, pairIds: [] };

  const idxA = chainA.findIndex((c) => c.id === lca.id);
  const idxB = chainB.findIndex((c) => c.id === lca.id);
  const childA = idxA >= 0 ? chainA[idxA + 1]?.id : undefined;
  const childB = idxB >= 0 ? chainB[idxB + 1]?.id : undefined;

  if (lca.type === 'Add' && childA && childB) {
    const iA = lca.terms.findIndex((t) => t.expr.id === childA);
    const iB = lca.terms.findIndex((t) => t.expr.id === childB);
    if (iA !== -1 && iB !== -1) {
      const lo = Math.min(iA, iB);
      const hi = Math.max(iA, iB);
      if (lo === 0 && hi === lca.terms.length - 1) {
        return { mode: 'node', selectedId: lca.id, pairIds: [] };
      }
      return {
        mode: 'group',
        selectedId: lca.id,
        pairIds: lca.terms.slice(lo, hi + 1).map((t) => t.expr.id),
      };
    }
  }

  return { mode: 'node', selectedId: lca.id, pairIds: [] };
}

/** Friendly localized role name for any AST node inside an equation. */
export function humanNodeRole(root: Expr, node: Expr, lang: 'ar' | 'en' | 'fr' = 'ar'): string {
  const isRoot = root.id === node.id;
  const parent = findParent(root, node.id);
  const tr = (ar: string, en: string, fr: string) => (lang === 'ar' ? ar : lang === 'fr' ? fr : en);
  if (isRoot) return tr('العبارة كاملة', 'Whole', 'Tout');
  if (parent?.type === 'Frac') {
    if (parent.num.id === node.id) return tr('البسط', 'Numerator', 'Numérateur');
    if (parent.den.id === node.id) return tr('المقام', 'Denominator', 'Dénominateur');
  }
  if (parent?.type === 'Pow' && parent.exp.id === node.id) return tr('الأس', 'Exponent', 'Exposant');
  if (parent?.type === 'Root' && parent.radicand.id === node.id) return tr('ما داخل الجذر', 'Radicand', 'Radicande');
  switch (node.type) {
    case 'Frac':
      return tr('كسر', 'Fraction', 'Fraction');
    case 'Add':
      return tr('مجموع / فرق', 'Sum', 'Somme');
    case 'Mul':
      return tr('جداء', 'Product', 'Produit');
    case 'Group':
      return tr('قوس (…)', 'Group', 'Groupe');
    case 'Root':
      return tr('جذر', 'Root', 'Racine');
    case 'Pow':
      return tr('قوة', 'Power', 'Puissance');
    case 'Func':
      return tr(`دالة ${node.name}`, `${node.name}(…)`, `${node.name}(…)`);
    case 'Neg':
      return tr('سالب', 'Negative', 'Opposé');
    case 'Sym':
      return tr('متغير', 'Variable', 'Variable');
    case 'Num':
      return tr('عدد', 'Number', 'Nombre');
  }
}

/** Pick a user-friendly initial node when clicking inside a fraction/power/function. */
export function smartDefaultSelection(root: Expr, hitId: string): string {
  const node = findById(root, hitId);
  if (!node) return hitId;
  const parent = findParent(root, hitId);
  // If user clicks a bare digit exponent like `2` inside `x²`, default to selecting `x²`!
  if (parent?.type === 'Pow' && parent.exp.id === hitId && node.type === 'Num') {
    return parent.id;
  }
  // If user clicks a bare variable directly inside a lone `x²`, select `x²` so they don't lose the power
  if (parent?.type === 'Pow' && parent.base.id === hitId && node.type === 'Sym') {
    return parent.id;
  }
  return hitId;
}

export function replaceById(root: Expr, targetId: string, replacement: Expr): Expr {
  if (root.id === targetId) return replacement;
  switch (root.type) {
    case 'Neg': {
      const nc = replaceById(root.child, targetId, replacement);
      return nc === root.child ? root : { ...root, child: nc };
    }
    case 'Add': {
      let changed = false;
      const nt = root.terms.map((st) => {
        const ne = replaceById(st.expr, targetId, replacement);
        if (ne !== st.expr) {
          changed = true;
          return { ...st, expr: ne };
        }
        return st;
      });
      return changed ? { ...root, terms: nt } : root;
    }
    case 'Mul': {
      let changed = false;
      const nf = root.factors.map((f) => {
        const ne = replaceById(f, targetId, replacement);
        if (ne !== f) {
          changed = true;
          return ne;
        }
        return f;
      });
      return changed ? { ...root, factors: nf } : root;
    }
    case 'Frac': {
      const nn = replaceById(root.num, targetId, replacement);
      const nd = replaceById(root.den, targetId, replacement);
      return nn === root.num && nd === root.den ? root : { ...root, num: nn, den: nd };
    }
    case 'Pow': {
      const nb = replaceById(root.base, targetId, replacement);
      const ne = replaceById(root.exp, targetId, replacement);
      return nb === root.base && ne === root.exp ? root : { ...root, base: nb, exp: ne };
    }
    case 'Root': {
      const nr = replaceById(root.radicand, targetId, replacement);
      const ni = root.index ? replaceById(root.index, targetId, replacement) : null;
      return nr === root.radicand && ni === root.index ? root : { ...root, radicand: nr, index: ni };
    }
    case 'Func': {
      let changed = false;
      const na = root.args.map((a) => {
        const ne = replaceById(a, targetId, replacement);
        if (ne !== a) {
          changed = true;
          return ne;
        }
        return a;
      });
      return changed ? { ...root, args: na } : root;
    }
    case 'Group': {
      const ni = replaceById(root.inner, targetId, replacement);
      return ni === root.inner ? root : { ...root, inner: ni };
    }
    default:
      return root;
  }
}

export function commuteSibling(root: Expr, targetId: string, delta: number): Expr | null {
  const parent = findParent(root, targetId);
  if (!parent) return null;
  if (parent.type === 'Add') {
    const idx = parent.terms.findIndex((t) => t.expr.id === targetId);
    if (idx === -1) return null;
    const dest = Math.max(0, Math.min(parent.terms.length - 1, idx + delta));
    if (dest === idx) return null;
    const mut = [...parent.terms];
    const [item] = mut.splice(idx, 1);
    mut.splice(dest, 0, item);
    return replaceById(root, parent.id, { ...parent, terms: mut });
  }
  if (parent.type === 'Mul') {
    const idx = parent.factors.findIndex((f) => f.id === targetId);
    if (idx === -1) return null;
    const dest = Math.max(0, Math.min(parent.factors.length - 1, idx + delta));
    if (dest === idx) return null;
    const mut = [...parent.factors];
    const [item] = mut.splice(idx, 1);
    mut.splice(dest, 0, item);
    return replaceById(root, parent.id, { ...parent, factors: mut });
  }
  return null;
}

/** Pulls leading MINUS outside the Group and flips every inner sign automatically. */
export function groupSelectedTerms(root: Expr, selectedExprIds: string[]): Expr | null {
  if (selectedExprIds.length < 2) return null;
  const firstParent = findParent(root, selectedExprIds[0]);
  if (!firstParent || firstParent.type !== 'Add') return null;
  const idSet = new Set(selectedExprIds);
  const chosen = firstParent.terms.filter((t) => idSet.has(t.expr.id));
  if (chosen.length < 2) return null;
  const insertIdx = firstParent.terms.findIndex((t) => idSet.has(t.expr.id));
  const remaining = firstParent.terms.filter((t) => !idSet.has(t.expr.id));
  const leadSign = chosen[0].sign;
  const innerTerms: SignedTerm[] =
    leadSign === 'MINUS' ? chosen.map((st) => ({ ...st, sign: flipSign(st.sign) })) : chosen;
  const groupNode: Expr = {
    type: 'Group',
    id: nextAstId('grp'),
    inner: {
      type: 'Add',
      id: nextAstId('add'),
      terms: innerTerms,
      originIds: chosen.map((t) => t.expr.id),
    },
    originIds: chosen.map((t) => t.expr.id),
  };
  const clampedIdx = Math.max(0, Math.min(remaining.length, insertIdx));
  remaining.splice(clampedIdx, 0, { id: nextAstId('t'), sign: leadSign, expr: groupNode });
  const replacement: Expr =
    remaining.length === 1 && remaining[0].sign === 'PLUS'
      ? remaining[0].expr
      : { ...firstParent, terms: remaining };
  return replaceById(root, firstParent.id, replacement);
}

export function ungroup(root: Expr, groupId: string): Expr | null {
  const node = findById(root, groupId);
  if (!node || node.type !== 'Group') return null;
  const parent = findParent(root, groupId);
  if (parent && parent.type === 'Add' && node.inner.type === 'Add') {
    const idx = parent.terms.findIndex((t) => t.expr.id === groupId);
    if (idx === -1) return null;
    const outerSign = parent.terms[idx].sign;
    const unpacked =
      outerSign === 'MINUS' ? node.inner.terms.map((t) => ({ ...t, sign: flipSign(t.sign) })) : node.inner.terms;
    const mut = [...parent.terms];
    mut.splice(idx, 1, ...unpacked);
    return replaceById(root, parent.id, { ...parent, terms: mut });
  }
  return replaceById(root, groupId, node.inner);
}

export function splitFraction(root: Expr, fracId: string): Expr | null {
  const frac = findById(root, fracId);
  if (!frac || frac.type !== 'Frac') return null;
  const numInner = frac.num.type === 'Group' ? frac.num.inner : frac.num;
  if (numInner.type !== 'Add') return null;
  const newTerms: SignedTerm[] = numInner.terms.map((st) => ({
    id: nextAstId('t'),
    sign: st.sign,
    expr: {
      type: 'Frac',
      id: nextAstId('fr'),
      num: st.expr,
      den: copyWithFreshIds(frac.den, 'd'),
      originIds: [frac.id, st.expr.id],
    },
  }));
  return replaceById(root, fracId, {
    type: 'Add',
    id: nextAstId('add'),
    terms: newTerms,
    originIds: [fracId],
  });
}

export function mulOne(root: Expr, targetId: string, factorE: Expr): Expr {
  const target = findById(root, targetId);
  if (!target) return root;
  const res: Expr =
    target.type === 'Frac'
      ? {
          type: 'Frac',
          id: nextAstId('fr'),
          num: {
            type: 'Mul',
            id: nextAstId('m'),
            factors: [copyWithFreshIds(factorE, 'e'), target.num],
            implicit: true,
          },
          den: {
            type: 'Mul',
            id: nextAstId('m'),
            factors: [copyWithFreshIds(factorE, 'e'), target.den],
            implicit: true,
          },
          originIds: [targetId],
        }
      : {
          type: 'Mul',
          id: nextAstId('m'),
          factors: [
            copyWithFreshIds(factorE, 'e'),
            {
              type: 'Frac',
              id: nextAstId('fr'),
              num: target,
              den: copyWithFreshIds(factorE, 'ed'),
              originIds: [targetId],
            },
          ],
          implicit: true,
          originIds: [targetId],
        };
  return replaceById(root, targetId, res);
}

export function addZero(root: Expr, targetId: string, termE: Expr): Expr {
  const target = findById(root, targetId);
  if (!target) return root;
  const terms: SignedTerm[] =
    target.type === 'Add'
      ? [
          ...target.terms,
          { id: nextAstId('t'), sign: 'PLUS', expr: copyWithFreshIds(termE, 'p') },
          { id: nextAstId('t'), sign: 'MINUS', expr: copyWithFreshIds(termE, 'm') },
        ]
      : [
          { id: nextAstId('t'), sign: 'PLUS', expr: target },
          { id: nextAstId('t'), sign: 'PLUS', expr: copyWithFreshIds(termE, 'p') },
          { id: nextAstId('t'), sign: 'MINUS', expr: copyWithFreshIds(termE, 'm') },
        ];
  return replaceById(root, targetId, {
    type: 'Add',
    id: nextAstId('add'),
    terms,
    originIds: [targetId],
  });
}

function removeOrReplaceFactor(side: Expr, targetId: string, repl: Expr | null): Expr {
  if (side.id === targetId) return repl ?? { type: 'Num', id: nextAstId('n'), value: '1' };
  if (side.type === 'Mul') {
    const out: Expr[] = [];
    for (const f of side.factors) {
      if (f.id === targetId) {
        if (repl) out.push(repl);
      } else {
        out.push(removeOrReplaceFactor(f, targetId, repl));
      }
    }
    if (out.length === 0) return { type: 'Num', id: nextAstId('n'), value: '1' };
    if (out.length === 1) return out[0];
    return { ...side, factors: out };
  }
  return side;
}

export function cancelAcrossFrac(root: Expr, idA: string, idB: string): { expr: Expr; guard: string } | null {
  const chainA = breadcrumbsTo(root, idA);
  const chainB = breadcrumbsTo(root, idB);
  let frac: Expr | null = null;
  const minLen = Math.min(chainA.length, chainB.length);
  for (let i = 0; i < minLen; i++) {
    if (chainA[i].id === chainB[i].id && chainA[i].expr.type === 'Frac') {
      frac = chainA[i].expr;
    }
  }
  if (!frac || frac.type !== 'Frac') return null;
  const inNumA = findById(frac.num, idA) !== null;
  const inDenB = findById(frac.den, idB) !== null;
  const inDenA = findById(frac.den, idA) !== null;
  const inNumB = findById(frac.num, idB) !== null;
  let numTargetId: string;
  let denTargetId: string;
  if (inNumA && inDenB) {
    numTargetId = idA;
    denTargetId = idB;
  } else if (inDenA && inNumB) {
    numTargetId = idB;
    denTargetId = idA;
  } else {
    return null;
  }
  const numExpr = findById(frac.num, numTargetId);
  const denExpr = findById(frac.den, denTargetId);
  if (!numExpr || !denExpr) return null;

  if (toCleanKaTeX(numExpr) === toCleanKaTeX(denExpr)) {
    const newN = removeOrReplaceFactor(frac.num, numTargetId, null);
    const newD = removeOrReplaceFactor(frac.den, denTargetId, null);
    const collapsed: Expr =
      newD.type === 'Num' && newD.value === '1'
        ? newN
        : { type: 'Frac', id: nextAstId('fr'), num: newN, den: newD, originIds: [frac.id] };
    return { expr: replaceById(root, frac.id, collapsed), guard: `${toPlainText(numExpr)}≠0` };
  }

  // Power reduction with identical base (e.g. x^3 vs x)
  const nbBase = numExpr.type === 'Pow' && numExpr.exp.type === 'Num' ? numExpr.base : numExpr;
  const nbExp = numExpr.type === 'Pow' && numExpr.exp.type === 'Num' ? parseInt(numExpr.exp.value, 10) || 1 : 1;
  const dbBase = denExpr.type === 'Pow' && denExpr.exp.type === 'Num' ? denExpr.base : denExpr;
  const dbExp = denExpr.type === 'Pow' && denExpr.exp.type === 'Num' ? parseInt(denExpr.exp.value, 10) || 1 : 1;
  if (toCleanKaTeX(nbBase) !== toCleanKaTeX(dbBase)) return null;

  const common = Math.min(nbExp, dbExp);
  const remN = nbExp - common;
  const remD = dbExp - common;
  const replN: Expr | null =
    remN === 0 ? null : remN === 1 ? nbBase : { type: 'Pow', id: nextAstId('p'), base: nbBase, exp: { type: 'Num', id: nextAstId('n'), value: String(remN) } };
  const replD: Expr | null =
    remD === 0 ? null : remD === 1 ? dbBase : { type: 'Pow', id: nextAstId('p'), base: dbBase, exp: { type: 'Num', id: nextAstId('n'), value: String(remD) } };
  const newN = removeOrReplaceFactor(frac.num, numTargetId, replN);
  const newD = removeOrReplaceFactor(frac.den, denTargetId, replD);
  const collapsed: Expr =
    newD.type === 'Num' && newD.value === '1'
      ? newN
      : { type: 'Frac', id: nextAstId('fr'), num: newN, den: newD, originIds: [frac.id] };
  return { expr: replaceById(root, frac.id, collapsed), guard: `${toPlainText(nbBase)}≠0` };
}

export function invertFraction(root: Expr, fracId: string): Expr | null {
  const frac = findById(root, fracId);
  if (!frac || frac.type !== 'Frac') return null;
  if (frac.den.type === 'Frac') {
    const numPart: Expr = {
      type: 'Mul',
      id: nextAstId('m'),
      factors: [frac.num, frac.den.den],
      implicit: true,
      originIds: [frac.id],
    };
    return replaceById(root, frac.id, {
      type: 'Frac',
      id: nextAstId('fr'),
      num: numPart,
      den: frac.den.num,
      originIds: [frac.id],
    });
  }
  if (frac.num.type === 'Frac') {
    const denPart: Expr = {
      type: 'Mul',
      id: nextAstId('m'),
      factors: [frac.num.den, frac.den],
      implicit: true,
      originIds: [frac.id],
    };
    return replaceById(root, frac.id, {
      type: 'Frac',
      id: nextAstId('fr'),
      num: frac.num.num,
      den: denPart,
      originIds: [frac.id],
    });
  }
  return null;
}

function isStdLimCandidate(frac: Expr): boolean {
  if (frac.type !== 'Frac') return false;
  const n = frac.num;
  const d = frac.den;
  if (n.type === 'Func' && (n.name === 'sin' || n.name === 'tan' || n.name === 'ln' || n.name === 'log')) return true;
  if (d.type === 'Func' && (d.name === 'sin' || d.name === 'tan')) return true;
  const nTxt = toPlainText(n);
  if (n.type === 'Add' && (nTxt.includes('cos') || nTxt.includes('e^') || nTxt.includes('ln'))) return true;
  return false;
}

export function availableNodeActions(root: Expr, node: Expr): string[] {
  const parent = findParent(root, node.id);
  const acts: string[] = [];
  if (parent && (parent.type === 'Add' || parent.type === 'Mul')) {
    acts.push('commute_left', 'commute_right');
  }
  if (node.type === 'Frac') {
    acts.push('cancel');
    const nInner = node.num.type === 'Group' ? node.num.inner : node.num;
    if (nInner.type === 'Add') acts.push('split_frac');
    if (node.num.type === 'Frac' || node.den.type === 'Frac') acts.push('invert_frac');
    if (isStdLimCandidate(node)) acts.push('std_lim');
    acts.push('derivative_number');
    const txt = toPlainText(node);
    if (txt.includes('ln') || txt.includes('e^') || txt.includes('exp')) acts.push('croissance_comparee');
  }
  if (node.type === 'Group') acts.push('ungroup');
  if (node.type === 'Func') {
    if (node.name === 'tan') acts.push('tan_sin_cos');
    if (node.name === 'sin') acts.push('double_angle_sin', 'expand_trig', 'trig_simp');
    if (node.name === 'cos') acts.push('double_angle_cos', 'expand_trig', 'trig_simp');
    if (node.name === 'ln' || node.name === 'log') acts.push('ln_expand', 'ln_combine');
    if (node.name === 'abs' || node.name === 'Abs') acts.push('abs_neg', 'abs_pos');
  }
  if (node.type === 'Add') {
    acts.push('factor', 'factor_root_x0', 'common_denom');
    const txt = toPlainText(node);
    if (node.terms.length === 2 && txt.includes('√')) {
      acts.push('conj_2');
      if (txt.includes('∛')) acts.push('conj_n');
    }
    if (node.terms.length === 2 && node.terms.some((t) => t.expr.type === 'Func' && t.expr.name === 'cos')) {
      acts.push('one_minus_cos', 'one_plus_cos');
    }
    if (txt.includes('ln')) acts.push('ln_combine');
  }
  if (node.type === 'Pow') {
    if (node.base.type === 'Func' && node.base.name === 'sin' && node.exp.type === 'Num' && node.exp.value === '2') {
      acts.push('pythag_sin2');
    }
    if (node.base.type === 'Func' && node.base.name === 'cos' && node.exp.type === 'Num' && node.exp.value === '2') {
      acts.push('pythag_cos2');
    }
    if (node.base.type === 'Sym' && node.base.name === 'e') {
      acts.push('exp_expand', 'exp_combine');
    } else {
      acts.push('exp_ln_rewrite');
    }
    acts.push('pow_simp');
  }
  if (node.type === 'Root' && node.radicand.type === 'Pow') {
    acts.push('abs_neg', 'abs_pos');
  }
  if (node.type === 'Mul') {
    acts.push('expand');
    const txt = toPlainText(node);
    if (txt.includes('ln') || txt.includes('e^') || txt.includes('exp')) acts.push('croissance_comparee');
  }
  acts.push('mul_one', 'add_zero', 'custom_factor', 'replace');
  return Array.from(new Set(acts));
}
