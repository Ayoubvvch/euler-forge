import { limitStateToCleanKaTeX } from '../ast/katex';
import type { LimitAstState, OracleVerdict, ShieldState } from '../ast/types';

export interface DerivationNode {
  id: string;
  parentId: string | null;
  childrenIds: string[];
  label: string;
  note: string;
  noteKind: 'ok' | 'info' | 'warn' | 'trap';
  astState: LimitAstState;
  shield: ShieldState | null;
  oracle: OracleVerdict | null;
  domainGuards: string[];
  timestamp: number;
  isSolved?: boolean;
  solvedValue?: string;
}

export interface DerivationDagState {
  rootId: string;
  currentId: string;
  nodes: Record<string, DerivationNode>;
  lastRedoMap: Record<string, string>; // parentId -> last visited childId
}

let dagSeq = 0;
function nextNodeId(): string {
  dagSeq += 1;
  return `step_${dagSeq}`;
}

export function createDag(
  initialAst: LimitAstState,
  shield: ShieldState | null,
  label = 'Initial Limit',
  note = ''
): DerivationDagState {
  const rootId = nextNodeId();
  const rootNode: DerivationNode = {
    id: rootId,
    parentId: null,
    childrenIds: [],
    label,
    note,
    noteKind: 'info',
    astState: initialAst,
    shield,
    oracle: null,
    domainGuards: initialAst.domainGuards ? [...initialAst.domainGuards] : [],
    timestamp: Date.now(),
  };
  return {
    rootId,
    currentId: rootId,
    nodes: { [rootId]: rootNode },
    lastRedoMap: {},
  };
}

export function pushStep(
  dag: DerivationDagState,
  payload: {
    astState: LimitAstState;
    label: string;
    note?: string;
    noteKind?: 'ok' | 'info' | 'warn' | 'trap';
    shield?: ShieldState | null;
    oracle?: OracleVerdict | null;
    addedGuards?: string[];
    isSolved?: boolean;
    solvedValue?: string;
  }
): DerivationDagState {
  const parent = dag.nodes[dag.currentId];
  const newId = nextNodeId();
  const mergedGuards = Array.from(
    new Set([...(parent?.domainGuards ?? []), ...(payload.addedGuards ?? [])])
  );
  const node: DerivationNode = {
    id: newId,
    parentId: parent.id,
    childrenIds: [],
    label: payload.label,
    note: payload.note ?? '',
    noteKind: payload.noteKind ?? 'info',
    astState: payload.astState,
    shield: payload.shield ?? null,
    oracle: payload.oracle ?? null,
    domainGuards: mergedGuards,
    timestamp: Date.now(),
    isSolved: payload.isSolved,
    solvedValue: payload.solvedValue,
  };
  return {
    ...dag,
    currentId: newId,
    nodes: {
      ...dag.nodes,
      [parent.id]: { ...parent, childrenIds: [...parent.childrenIds, newId] },
      [newId]: node,
    },
    lastRedoMap: {
      ...dag.lastRedoMap,
      [parent.id]: newId,
    },
  };
}

export function undoDag(dag: DerivationDagState): DerivationDagState {
  const cur = dag.nodes[dag.currentId];
  if (!cur || !cur.parentId) return dag;
  return {
    ...dag,
    currentId: cur.parentId,
    lastRedoMap: { ...dag.lastRedoMap, [cur.parentId]: cur.id },
  };
}

export function redoDag(dag: DerivationDagState): DerivationDagState {
  const cur = dag.nodes[dag.currentId];
  if (!cur || cur.childrenIds.length === 0) return dag;
  const preferred = dag.lastRedoMap[cur.id];
  const nextId = preferred && cur.childrenIds.includes(preferred) ? preferred : cur.childrenIds[cur.childrenIds.length - 1];
  return { ...dag, currentId: nextId };
}

export function jumpToNode(dag: DerivationDagState, nodeId: string): DerivationDagState {
  if (!dag.nodes[nodeId]) return dag;
  const target = dag.nodes[nodeId];
  const nextRedo = target.parentId ? { ...dag.lastRedoMap, [target.parentId]: nodeId } : dag.lastRedoMap;
  return { ...dag, currentId: nodeId, lastRedoMap: nextRedo };
}

export function forkFromRoot(dag: DerivationDagState): DerivationDagState {
  return { ...dag, currentId: dag.rootId };
}

export function getPathToNode(dag: DerivationDagState, nodeId: string = dag.currentId): DerivationNode[] {
  const path: DerivationNode[] = [];
  let cursor: DerivationNode | undefined = dag.nodes[nodeId];
  while (cursor) {
    path.push(cursor);
    cursor = cursor.parentId ? dag.nodes[cursor.parentId] : undefined;
  }
  return path.reverse();
}

export function exportPathLatex(
  dag: DerivationDagState,
  nodeId: string = dag.currentId,
  justifications: string[] = []
): string {
  const path = getPathToNode(dag, nodeId);
  const lines = path.map((n, i) => {
    const math = limitStateToCleanKaTeX(n.astState);
    if (i === 0) return math;
    return `= ${math} \\quad \\text{(${n.label})}`;
  });
  const last = path[path.length - 1];
  if (last?.isSolved && last.solvedValue) {
    lines.push(`= ${last.solvedValue}`);
  }
  const justBlock =
    justifications.length > 0
      ? `\n% Justifications:\n${justifications.map((j) => `% - ${j}`).join('\n')}`
      : '';
  return `\\begin{aligned}\n${lines.join(' \\\\\n')}\n\\end{aligned}${justBlock}`;
}

export function exportPathMarkdown(
  dag: DerivationDagState,
  nodeId: string = dag.currentId,
  justifications: string[] = []
): string {
  const path = getPathToNode(dag, nodeId);
  const lines = path.map((n, i) => {
    const prefix = i === 0 ? 'Start' : `Step ${i} (${n.label})`;
    const badge = n.oracle ? ` [${n.oracle.badge}]` : '';
    return `- **${prefix}**${badge}: $${limitStateToCleanKaTeX(n.astState)}$${n.note ? ` — ${n.note}` : ''}`;
  });
  if (justifications.length > 0) {
    lines.push('', '**التبريرات المنهجية (2BAC):**');
    justifications.forEach((j) => lines.push(`- ${j}`));
  }
  const last = path[path.length - 1];
  if (last?.isSolved && last.solvedValue) {
    lines.push(`\n**Final Answer:** $${last.solvedValue}$`);
  }
  return lines.join('\n');
}
