/**
 * Immutable presentation-preserving Math AST for Euler Forge.
 *
 * Hard Invariants:
 *  1. Signs belong strictly to SignedTerm inside Add — never Mul(-1, x) inside sums.
 *  2. Explicit Frac and Root — never Pow(x, -1) or Pow(x, 1/2).
 *  3. Explicit Group for user parentheses.
 *  4. Structural ID sharing across untouched subtrees + originIds lineage.
 */

export type Sign = 'PLUS' | 'MINUS';

export function flipSign(s: Sign): Sign {
  return s === 'PLUS' ? 'MINUS' : 'PLUS';
}

export type LimitDir = 'BOTH' | 'PLUS' | 'MINUS';

export interface SignedTerm {
  id: string;
  sign: Sign;
  expr: Expr;
}

export interface NumNode {
  type: 'Num';
  id: string;
  value: string;
  originIds?: string[];
}

export interface SymNode {
  type: 'Sym';
  id: string;
  name: string;
  originIds?: string[];
}

export interface NegNode {
  type: 'Neg';
  id: string;
  child: Expr;
  originIds?: string[];
}

export interface AddNode {
  type: 'Add';
  id: string;
  terms: SignedTerm[];
  originIds?: string[];
}

export interface MulNode {
  type: 'Mul';
  id: string;
  factors: Expr[];
  implicit?: boolean;
  originIds?: string[];
}

export interface FracNode {
  type: 'Frac';
  id: string;
  num: Expr;
  den: Expr;
  originIds?: string[];
}

export interface PowNode {
  type: 'Pow';
  id: string;
  base: Expr;
  exp: Expr;
  originIds?: string[];
}

export interface RootNode {
  type: 'Root';
  id: string;
  radicand: Expr;
  index: Expr | null;
  originIds?: string[];
}

export interface FuncNode {
  type: 'Func';
  id: string;
  name: string;
  args: Expr[];
  originIds?: string[];
}

export interface GroupNode {
  type: 'Group';
  id: string;
  inner: Expr;
  originIds?: string[];
}

export type Expr =
  | NumNode
  | SymNode
  | NegNode
  | AddNode
  | MulNode
  | FracNode
  | PowNode
  | RootNode
  | FuncNode
  | GroupNode;

export interface LimitAstState {
  variable: string;
  target: Expr;
  dir: LimitDir;
  body: Expr;
  domainGuards?: string[];
}

export interface OracleVerdict {
  status:
    | 'POINTWISE_EXACT'
    | 'LIMIT_ONLY_EQ'
    | 'COORD_SUB'
    | 'SIGN_TRAP'
    | 'ILLEGAL_PARTIAL_LIMIT'
    | 'WRONG_MOVE';
  badge: string;
  counterexample: string;
  note: string;
}

export interface ShieldState {
  code: string;
  label: string;
  form_badge: string;
  form_status: 'indet' | 'resolved' | 'needs_sign' | 'info';
  form_summary: string;
  is_indeterminate: boolean;
  is_ready: boolean;
  eval_value: string;
}

export type DragActionKind =
  | 'COMMUTE'
  | 'CANCEL'
  | 'FACTOR'
  | 'FORCED_FACTOR'
  | 'DISTRIBUTE'
  | 'SPLIT_FRAC'
  | 'MERGE_FRAC'
  | 'ROOT_EXTRACT';

export interface DragDropTarget {
  targetId: string;
  action: DragActionKind;
  previewLatex: string;
  badge: string;
  resultExpr: Expr;
  guard?: string;
}

export interface BreadcrumbItem {
  id: string;
  label: string;
  expr: Expr;
}

export interface NodeProbe {
  text: string;
  kind: 'zero' | 'inf' | 'finite' | 'const' | 'osc' | 'warn' | 'info';
}

export interface SandboxOptionItem {
  id: string;
  label: string;
  scope?: string;
  order?: number;
  is_correct_sign?: boolean;
  factor_srepr?: string;
  target_srepr?: string;
  pivot_srepr?: string;
  inv_srepr?: string;
  new_kind?: string;
  new_sym?: string;
  new_side?: string;
}

export interface SandboxOptions {
  has_fraction: boolean;
  scopes: Array<{ id: string; label: string }>;
  factor_options: SandboxOptionItem[];
  conj2_options: SandboxOptionItem[];
  conjn_options: SandboxOptionItem[];
  pivot_options: SandboxOptionItem[];
  subst_options: SandboxOptionItem[];
  identity_options: SandboxOptionItem[];
}

export interface SessionMeta {
  seed: string;
  technique: string;
  difficulty: number;
  sub_pattern: string;
  expected_tools: string[];
  strategy_hints: string[];
  trap_alert: string;
}

export interface MicroscopeRow {
  x: string;
  x_num: number;
  orig: string;
  curr: string;
  low: string | null;
  high: string | null;
  match: boolean;
  rel_err: number | null;
}

export interface MicroscopePlotPoint {
  x: number;
  orig: number | null;
  curr: number | null;
  low: number | null;
  high: number | null;
}

export interface MicroscopeData {
  table: MicroscopeRow[];
  plot: {
    points: MicroscopePlotPoint[];
    x_min: number;
    x_max: number;
    y_min: number;
    y_max: number;
    x0_marker: number | null;
    limit_y: number | null;
    is_discrete: boolean;
  };
}

export interface SignStudyInfo {
  var_name: string;
  target_str: string;
  direction: LimitDir;
  num_latex: string;
  den_latex: string;
  lim_num_plain: string;
  num_sign: string;
  den_sign_left: string;
  den_sign_right: string;
  lim_left_plain: string;
  lim_right_plain: string;
  lim_left_latex: string;
  lim_right_latex: string;
  expected_den: string;
  expected_final: string;
}

export interface ProofAuditCheck {
  id: string;
  passed: boolean;
  required: boolean;
  title: string;
  detail: string;
}

export interface ProofAuditResult {
  can_shatter_strict: boolean;
  needs_sign_study: boolean;
  needs_squeeze?: boolean;
  score_20: number;
  checks: ProofAuditCheck[];
  guards: string[];
  justifications?: string[];
  justifications_ar: string[];
  shield: ShieldState;
}

let idSeq = 1000;
export function nextAstId(prefix = 'k'): string {
  idSeq += 1;
  return `${prefix}${idSeq}`;
}
