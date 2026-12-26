import { describe, expect, it } from 'vitest';
import { computeDropTargets } from '../ast/drag';
import { limitStateToCleanKaTeX, limitStateToInteractiveKaTeX, toCleanKaTeX, toPlainText } from '../ast/katex';
import {
  cancelAcrossFrac,
  commuteSibling,
  expandSelectionId,
  groupSelectedTerms,
  humanNodeRole,
  selectExpressionRange,
  shrinkSelectionId,
  smartDefaultSelection,
  splitFraction,
  ungroup,
} from '../ast/ops';
import type { Expr, LimitAstState } from '../ast/types';
import { createDag, exportPathLatex, forkFromRoot, getPathToNode, pushStep, redoDag, undoDag } from '../tree/derivationDag';
import { compareSemver } from '../update/updater';

describe('Euler Forge Core AST & Drag Engine', () => {
  it('emits clean and interactive KaTeX with mathbin and htmlId', () => {
    const expr: Expr = {
      type: 'Frac',
      id: 'fr1',
      num: {
        type: 'Add',
        id: 'add1',
        terms: [
          { id: 't1', sign: 'PLUS', expr: { type: 'Sym', id: 's1', name: 'x' } },
          { id: 't2', sign: 'MINUS', expr: { type: 'Num', id: 'n1', value: '2' } },
        ],
      },
      den: { type: 'Sym', id: 's2', name: 'x' },
    };
    const clean = toCleanKaTeX(expr);
    expect(clean).toBe('\\frac{x - 2}{x}');
    const inter = limitStateToInteractiveKaTeX({
      variable: 'x',
      target: { type: 'Num', id: 'lim_t', value: '2' },
      dir: 'PLUS',
      body: expr,
    });
    expect(inter).toContain('\\htmlId{fr1}');
    expect(inter).toContain('\\mathbin{');
    expect(inter).toContain('2^+');
  });

  it('handles minus-sign flipping during groupSelectedTerms and ungroup', () => {
    // sin(x) - cos(x) - 1
    const expr: Expr = {
      type: 'Add',
      id: 'add1',
      terms: [
        { id: 't1', sign: 'PLUS', expr: { type: 'Func', id: 'fn1', name: 'sin', args: [{ type: 'Sym', id: 'x1', name: 'x' }] } },
        { id: 't2', sign: 'MINUS', expr: { type: 'Func', id: 'fn2', name: 'cos', args: [{ type: 'Sym', id: 'x2', name: 'x' }] } },
        { id: 't3', sign: 'MINUS', expr: { type: 'Num', id: 'n1', value: '1' } },
      ],
    };
    const grouped = groupSelectedTerms(expr, ['fn2', 'n1']);
    expect(grouped).not.toBeNull();
    expect(toPlainText(grouped!)).toBe('sin(x) − (cos(x) + 1)');

    const grpId = grouped!.type === 'Add' ? grouped!.terms[1].expr.id : '';
    const ungrouped = ungroup(grouped!, grpId);
    expect(ungrouped).not.toBeNull();
    expect(toPlainText(ungrouped!)).toBe('sin(x) − cos(x) − 1');
  });

  it('commutes sibling terms preserving signs', () => {
    const expr: Expr = {
      type: 'Add',
      id: 'add1',
      terms: [
        { id: 't1', sign: 'PLUS', expr: { type: 'Sym', id: 'a1', name: 'x' } },
        { id: 't2', sign: 'MINUS', expr: { type: 'Num', id: 'b1', value: '3' } },
      ],
    };
    const moved = commuteSibling(expr, 'b1', -1);
    expect(moved).not.toBeNull();
    expect(toPlainText(moved!)).toBe('−3 + x');
  });

  it('cancels factors and reduces powers across Frac bars', () => {
    const expr: Expr = {
      type: 'Frac',
      id: 'fr1',
      num: {
        type: 'Pow',
        id: 'p1',
        base: { type: 'Sym', id: 'x1', name: 'x' },
        exp: { type: 'Num', id: 'e1', value: '3' },
      },
      den: { type: 'Sym', id: 'x2', name: 'x' },
    };
    const cancelled = cancelAcrossFrac(expr, 'p1', 'x2');
    expect(cancelled).not.toBeNull();
    expect(toPlainText(cancelled!.expr)).toBe('x^2');
    expect(cancelled!.guard).toBe('x≠0');
  });

  it('computes drag targets including ROOT_EXTRACT with |x| guard', () => {
    const expr: Expr = {
      type: 'Root',
      id: 'rt1',
      index: null,
      radicand: {
        type: 'Add',
        id: 'add1',
        terms: [
          {
            id: 't1',
            sign: 'PLUS',
            expr: { type: 'Pow', id: 'p1', base: { type: 'Sym', id: 'x1', name: 'x' }, exp: { type: 'Num', id: 'e1', value: '2' } },
          },
          { id: 't2', sign: 'PLUS', expr: { type: 'Num', id: 'n1', value: '1' } },
        ],
      },
    };
    const targets = computeDropTargets(expr, 'p1');
    const rootExt = targets.find((t) => t.action === 'ROOT_EXTRACT');
    expect(rootExt).toBeDefined();
    expect(toPlainText(rootExt!.resultExpr)).toContain('|x|');
    expect(rootExt!.guard).toContain('|x|');
    const forced = targets.find((t) => t.action === 'FORCED_FACTOR');
    expect(forced).toBeDefined();
  });

  it('splits fraction preserving signs', () => {
    const expr: Expr = {
      type: 'Frac',
      id: 'fr1',
      num: {
        type: 'Add',
        id: 'add1',
        terms: [
          { id: 't1', sign: 'PLUS', expr: { type: 'Sym', id: 'x1', name: 'x' } },
          { id: 't2', sign: 'MINUS', expr: { type: 'Num', id: 'n1', value: '1' } },
        ],
      },
      den: { type: 'Sym', id: 'x2', name: 'x' },
    };
    const split = splitFraction(expr, 'fr1');
    expect(split).not.toBeNull();
    expect(toPlainText(split!)).toBe('x / x − 1 / x');
  });

  it('supports branching Derivation DAG undo/redo/fork/export', () => {
    const st0: LimitAstState = {
      variable: 'x',
      target: { type: 'Num', id: 'lt', value: '0' },
      dir: 'BOTH',
      body: { type: 'Sym', id: 'x0', name: 'x' },
    };
    const stA: LimitAstState = { ...st0, body: { type: 'Num', id: 'n1', value: '1' } };
    const stB: LimitAstState = { ...st0, body: { type: 'Num', id: 'n2', value: '2' } };

    let dag = createDag(st0, null);
    dag = pushStep(dag, { astState: stA, label: 'Branch A', isSolved: true, solvedValue: '1' });
    const branchAId = dag.currentId;
    dag = forkFromRoot(dag);
    dag = pushStep(dag, { astState: stB, label: 'Branch B' });

    expect(dag.nodes[dag.rootId].childrenIds.length).toBe(2);
    expect(getPathToNode(dag).length).toBe(2);

    dag = undoDag(dag);
    expect(dag.currentId).toBe(dag.rootId);
    dag = redoDag(dag);
    expect(dag.nodes[dag.currentId].label).toBe('Branch B');

    const latex = exportPathLatex(dag, branchAId, ['شرط التعريف: x-2≠0']);
    expect(latex).toContain('Branch A');
    expect(latex).toContain('x-2≠0');
    expect(latex).toContain(limitStateToCleanKaTeX(st0));
  });

  it('compares SemVer tags cleanly for updater', () => {
    expect(compareSemver('v1.2.1', '1.2.0')).toBeGreaterThan(0);
    expect(compareSemver('1.10.0', 'v1.2.9')).toBeGreaterThan(0);
    expect(compareSemver('v1.2.0', '1.2.0')).toBe(0);
    expect(compareSemver('1.1.9', 'v1.2.0')).toBeLessThan(0);
  });

  it('supports smart expression selection, hierarchy widen/narrow, and range selection', () => {
    // (x^2 + sin(x) - 1) / (x - 2)
    const expr: Expr = {
      type: 'Frac',
      id: 'fr',
      num: {
        type: 'Add',
        id: 'numAdd',
        terms: [
          {
            id: 't1',
            sign: 'PLUS',
            expr: { type: 'Pow', id: 'p1', base: { type: 'Sym', id: 'x1', name: 'x' }, exp: { type: 'Num', id: 'e2', value: '2' } },
          },
          { id: 't2', sign: 'PLUS', expr: { type: 'Func', id: 's1', name: 'sin', args: [{ type: 'Sym', id: 'x2', name: 'x' }] } },
          { id: 't3', sign: 'MINUS', expr: { type: 'Num', id: 'c1', value: '1' } },
        ],
      },
      den: {
        type: 'Add',
        id: 'denAdd',
        terms: [
          { id: 't4', sign: 'PLUS', expr: { type: 'Sym', id: 'x3', name: 'x' } },
          { id: 't5', sign: 'MINUS', expr: { type: 'Num', id: 'c2', value: '2' } },
        ],
      },
    };

    // Clicking bare exponent `2` selects `x^2` (not trapped on lone digit)
    expect(smartDefaultSelection(expr, 'e2')).toBe('p1');
    // Widen/narrow hierarchy
    expect(expandSelectionId(expr, 'p1')).toBe('numAdd');
    expect(expandSelectionId(expr, 'numAdd')).toBe('fr');
    expect(shrinkSelectionId(expr, 'fr')).toBe('numAdd');
    // Range selection across contiguous terms (sin(x) - 1)
    const rng = selectExpressionRange(expr, 's1', 'c1');
    expect(rng.mode).toBe('group');
    expect(rng.pairIds).toEqual(['s1', 'c1']);
    // Friendly Arabic role labels
    expect(humanNodeRole(expr, expr.num, 'ar')).toBe('البسط');
    expect(humanNodeRole(expr, expr.den, 'ar')).toBe('المقام');
  });
});
