import { useCallback, useEffect, useRef } from 'react';
import { GameNode } from '../../game/types';
import { useRoomStore } from '../../store/roomStore';
import { useI18n } from '../../i18n';
import { useStepFor, stepBack, stepForward, navigateWhole } from '../../store/captureStepView';
import CaptureSubSteps from './CaptureSubSteps';
import MoveGlyphMark from './MoveGlyphMark';
import GameWinMarker from './GameWinMarker';

interface MoveElementProps {
  node: GameNode;
  isCurrentMove: boolean;
  onNavigate: (node: GameNode) => void;
  activeRef?: React.RefObject<HTMLSpanElement>;
}

function MoveElement({ node, isCurrentMove, onNavigate, activeRef }: MoveElementProps) {
  const moveNum = `${node.moveNumber}. `;

  return (
    <span
      ref={isCurrentMove ? activeRef : undefined}
      onClick={() => onNavigate(node)}
      className={`
        cursor-pointer px-1 rounded transition-colors select-none whitespace-nowrap
        ${isCurrentMove ? 'bg-indigo-500 text-white' : 'hover:bg-gray-200 dark:hover:bg-gray-700'}
      `}
    >
      {moveNum}
      {node.notation}
      <MoveGlyphMark node={node} onDark={isCurrentMove} />
    </span>
  );
}

// The single linear line that runs THROUGH `current`: its ancestors (root →
// current) followed by the main-line continuation after it (children[0] chain).
// Branches are not shown here — they live in the navigable tree in the Plan tab.
// This keeps the top strip a clean, readable line even deep in analysis.
function lineThroughNode(current: GameNode): GameNode[] {
  const up: GameNode[] = [];
  let n: GameNode | null = current;
  while (n) {
    up.unshift(n);
    n = n.parent;
  }
  const down: GameNode[] = [];
  let m: GameNode | undefined = current.children[0];
  while (m) {
    down.push(m);
    m = m.children[0];
  }
  return [...up, ...down]; // up[0] is the root (move === null)
}


export default function OnlineMoveHistory({ locked = false }: { locked?: boolean }) {
  const { t } = useI18n();
  const {
    state,
    winType,
    gameTree,
    currentNode,
    navigateToNode,
    isAnalyzing,
    analysisGameTree,
    analysisCurrentNode,
    analysisNavigateToNode,
  } = useRoomStore();

  // In analysis the strip shows the line through the position you're viewing;
  // in the live game it's the game's main line (currentNode is its tip).
  const activeTree = isAnalyzing && analysisGameTree ? analysisGameTree : gameTree;
  const activeCurrentNode = isAnalyzing && analysisCurrentNode ? analysisCurrentNode : currentNode;
  const activeNavigate = isAnalyzing ? analysisNavigateToNode : navigateToNode;

  // ←/→ walk jump by jump through multi-jump captures (see captureStepView).
  const step = useStepFor(activeCurrentNode);
  const navigatePrev = useCallback(() => {
    stepBack(activeCurrentNode, step, activeNavigate);
  }, [activeCurrentNode, step, activeNavigate]);

  const navigateNext = useCallback(() => {
    stepForward(activeCurrentNode, step, activeNavigate);
  }, [activeCurrentNode, step, activeNavigate]);
  const navigateTo = useCallback((n: GameNode) => navigateWhole(n, activeNavigate), [activeNavigate]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (locked) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') {
        navigatePrev();
      } else if (e.key === 'ArrowRight') {
        navigateNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigatePrev, navigateNext, locked]);

  const activeRef = useRef<HTMLSpanElement>(null);
  const didInitialScrollRef = useRef(false);
  useEffect(() => {
    const behavior: ScrollBehavior = didInitialScrollRef.current ? 'smooth' : 'auto';
    activeRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior });
    didInitialScrollRef.current = true;
  }, [activeCurrentNode.id]);

  // Skip the root (move === null); it's rendered as the "0. start" crumb.
  const lineMoves = lineThroughNode(activeCurrentNode).filter(n => n.move);
  const isAtStart = activeCurrentNode.id === activeTree.id;
  // Append a victory marker after the move list when the (live) game has ended.
  // In analysis different branches end differently, so don't show.
  const marker = !isAnalyzing ? <GameWinMarker winner={state.winner} winType={winType} /> : null;

  if (lineMoves.length === 0) {
    return <div className="p-1 text-xs text-gray-500 dark:text-gray-400">{t.noMovesYet}</div>;
  }

  return (
    <div
      ref={element => { if (element) element.inert = locked; }}
      className="match-moves flex gap-1 overflow-x-auto whitespace-nowrap text-xs md:text-sm font-mono text-gray-800 dark:text-gray-200 [&::-webkit-scrollbar]:hidden"
      style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' } as React.CSSProperties}
    >
      <span
        ref={isAtStart ? activeRef : undefined}
        onClick={() => navigateTo(activeTree)}
        className={`cursor-pointer px-1 rounded transition-colors select-none whitespace-nowrap ${isAtStart ? 'bg-indigo-500 text-white' : 'hover:bg-gray-200 dark:hover:bg-gray-700'}`}
      >
        {`0. ${t.moveStart}`}
      </span>
      {lineMoves.map(node => (
        <span key={node.id} className="inline-flex items-center gap-0.5">
          <MoveElement
            node={node}
            isCurrentMove={node.id === activeCurrentNode.id && step == null}
            onNavigate={navigateTo}
            activeRef={activeRef}
          />
          <CaptureSubSteps node={node} boardSize={state.boardSize} isCurrent={node.id === activeCurrentNode.id} compact />
        </span>
      ))}
      {marker}
    </div>
  );
}
