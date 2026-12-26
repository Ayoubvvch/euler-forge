import { useState } from 'react';
import {
  Undo2,
  Redo2,
  RotateCcw,
  GitBranch,
  Copy,
  Check,
  PlayCircle,
  Trophy,
  AlertTriangle,
} from 'lucide-react';
import { limitStateToCleanKaTeX } from '../../../core/ast/katex';
import {
  exportPathLatex,
  exportPathMarkdown,
  type DerivationDagState,
} from '../../../core/tree/derivationDag';
import { KaTeXMath } from '../../../ui/components/KaTeXMath';
import type { I18nStrings } from '../../../ui/i18n';

interface DerivationTreeProps {
  dag: DerivationDagState;
  justifications?: string[];
  strings: I18nStrings;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onJump: (id: string) => void;
  onForkFromRoot: () => void;
  onReplay: () => void;
}

interface FlatTreeItem {
  id: string;
  depth: number;
  branchIdx: number;
}

function flattenDag(dag: DerivationDagState): FlatTreeItem[] {
  const out: FlatTreeItem[] = [];
  function dfs(id: string, depth: number, branchIdx: number) {
    const node = dag.nodes[id];
    if (!node) return;
    out.push({ id, depth, branchIdx });
    node.childrenIds.forEach((cid, i) => {
      dfs(cid, depth + (node.childrenIds.length > 1 ? 1 : 0), i + 1);
    });
  }
  dfs(dag.rootId, 0, 1);
  return out;
}

export function DerivationTree({
  dag,
  justifications = [],
  strings,
  onUndo,
  onRedo,
  onReset,
  onJump,
  onForkFromRoot,
  onReplay,
}: DerivationTreeProps) {
  const [copiedMode, setCopiedMode] = useState<'tex' | 'md' | null>(null);
  const flat = flattenDag(dag);
  const curNode = dag.nodes[dag.currentId];
  const canUndo = !!curNode?.parentId;
  const canRedo = (curNode?.childrenIds?.length ?? 0) > 0;

  async function handleCopy(mode: 'tex' | 'md') {
    const txt =
      mode === 'tex'
        ? exportPathLatex(dag, dag.currentId, justifications)
        : exportPathMarkdown(dag, dag.currentId, justifications);
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      // Fallback for restricted WebView2 / HTTP contexts
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(null), 1600);
  }

  return (
    <aside className="panel-card" data-testid="derivation-tree">
      <div className="panel-header">
        <span className="panel-title">
          <GitBranch size={14} color="var(--teal)" />
          {strings.derivationTree}
        </span>
        <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
          {Object.keys(dag.nodes).length - 1} {strings.stepsCount}
        </span>
      </div>

      {/* Controls */}
      <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        <button type="button" className="ctrl-btn icon-only" disabled={!canUndo} onClick={onUndo} title={`${strings.undo} (Ctrl+Z)`}>
          <Undo2 size={13} />
        </button>
        <button type="button" className="ctrl-btn icon-only" disabled={!canRedo} onClick={onRedo} title={`${strings.redo} (Ctrl+Y)`}>
          <Redo2 size={13} />
        </button>
        <button type="button" className="ctrl-btn icon-only" onClick={onReset} title={strings.reset}>
          <RotateCcw size={13} />
        </button>
        <button type="button" className="ctrl-btn" style={{ flex: 1, justifyContent: 'center', fontSize: 11 }} onClick={onForkFromRoot}>
          <GitBranch size={12} />
          {strings.forkFromRoot}
        </button>
        <button type="button" className="ctrl-btn icon-only" onClick={onReplay} title={strings.replay}>
          <PlayCircle size={13} />
        </button>
      </div>

      <div className="panel-body">
        {flat.map((item) => {
          const n = dag.nodes[item.id];
          if (!n) return null;
          const isCurrent = item.id === dag.currentId;
          const indentPx = Math.min(36, item.depth * 14);
          return (
            <div
              key={n.id}
              style={{ marginInlineStart: indentPx }}
              className={`dag-node-card ${isCurrent ? 'current' : ''} ${n.isSolved ? 'solved' : ''} ${n.noteKind === 'trap' ? 'trap' : ''}`}
              onClick={() => onJump(n.id)}
            >
              <div className="dag-node-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {n.isSolved && <Trophy size={11} color="var(--green)" />}
                  {n.noteKind === 'trap' && <AlertTriangle size={11} color="var(--red)" />}
                  {n.label}
                </span>
                {n.oracle && (
                  <span
                    className="math-ltr"
                    style={{
                      fontSize: 9.5,
                      color:
                        n.oracle.status === 'POINTWISE_EXACT'
                          ? 'var(--green)'
                          : n.oracle.status === 'LIMIT_ONLY_EQ'
                            ? 'var(--teal)'
                            : 'var(--red)',
                    }}
                  >
                    {n.oracle.badge}
                  </span>
                )}
              </div>
              <div className="dag-node-math math-ltr">
                <KaTeXMath tex={limitStateToCleanKaTeX(n.astState)} />
              </div>
              {n.isSolved && n.solvedValue && (
                <div className="math-ltr" style={{ fontSize: 11.5, color: 'var(--green)', fontWeight: 700, paddingTop: 2 }}>
                  <KaTeXMath tex={`\\Rightarrow ${n.solvedValue}`} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Export Bar */}
      <div style={{ padding: '8px 10px', borderTop: '1px solid var(--border)', display: 'flex', gap: 6 }}>
        <button type="button" className="ctrl-btn" style={{ flex: 1, justifyContent: 'center', fontSize: 11 }} onClick={() => handleCopy('tex')}>
          {copiedMode === 'tex' ? <Check size={12} color="var(--green)" /> : <Copy size={12} />}
          {copiedMode === 'tex' ? strings.copied : strings.copyLatex}
        </button>
        <button type="button" className="ctrl-btn" style={{ flex: 1, justifyContent: 'center', fontSize: 11 }} onClick={() => handleCopy('md')}>
          {copiedMode === 'md' ? <Check size={12} color="var(--green)" /> : <Copy size={12} />}
          {copiedMode === 'md' ? strings.copied : strings.copyMarkdown}
        </button>
      </div>
    </aside>
  );
}
