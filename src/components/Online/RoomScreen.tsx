import MatchLayout from '../UI/MatchLayout';
import PlayerBar from '../UI/PlayerBar';
import BoardGuidance from '../UI/BoardGuidance';
import { navigateWhole, useCaptureStepView } from '../../store/captureStepView';
import { findDeepestMainLine } from '../../utils/gameTreeUtils';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useRoomStore, rebuildRoomState } from '../../store/roomStore';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import { berserkRoom } from '../../db/roomsApi';
import HexBoard from '../Board/HexBoard';
import { ChatPanel } from './ChatPanel';
import MarbleSelector from '../UI/MarbleSelector';
import SaveToStudy from '../Studies/SaveToStudy';
import { getValidRemovableRings } from '../../game/Board';
import { getWinType, createInitialState } from '../../game/GameEngine';
import { stateToZip } from '../../game/zip';
import { treeToZen } from '../../game/zen';
import MoreGameActions from '../UI/MoreGameActions';
import { GameNode } from '../../game/types';
import { nodeDepth, mainLineNodeAtDepth } from '../../utils/gameTreeUtils';
import PlayerProfileModal from '../Auth/PlayerProfileModal';
import RulesContent from '../UI/RulesContent';
import OnlineMoveHistory from '../UI/OnlineMoveHistory';
import MoveNavButtons from '../UI/MoveNavButtons';
import OpeningExplorerPanel from './OpeningExplorerPanel';
import { getWinTypeLabel, useI18n } from '../../i18n';
import { formatTimeControl, formatMatchClock, formatTimeControlShort } from '../../utils/timeControl';
import { useCaptureSteps } from '../Board/useCaptureSteps';
import { useActiveCaptureStep } from '../../store/captureStepView';
import GameResultBar from '../UI/GameResultBar';
import NotationButtons from '../UI/NotationButtons';
import { Undo2, BookOpen, CircleDot, Clock3, Eye, Flag, FlaskConical, Link2, Menu, MessageCircle, Moon, Play, Sun, Trophy, X, Zap } from 'lucide-react';

const noop = () => {};

export function RoomScreen() {
  const { t } = useI18n();
  const { toggleDarkMode, isDarkMode } = useUIStore();
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const watchOnly = searchParams.get('watch') === '1';
  const [copied, setCopied] = useState(false);
  const [showMobileHeaderMenu, setShowMobileHeaderMenu] = useState(false);
  const [mobileTab, setMobileTab] = useState<'game' | 'chat' | 'plan'>('game');
  const [rightTab, setRightTab] = useState<'moves' | 'chat' | 'info' | 'plan'>('moves');
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const [readThrough, setReadThrough] = useState(0);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showSurrenderConfirm, setShowSurrenderConfirm] = useState(false);
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());
  const [addTimeCooldown, setAddTimeCooldown] = useState(false);
  const [berserking, setBerserking] = useState(false);

  const navTabs: Array<{ id: string; label: string; authOnly?: boolean }> = [
    { id: 'playLocal', label: t.playLocal },
    { id: 'loadGame', label: t.loadGame },
    { id: 'rules', label: t.rules },
    { id: 'players', label: t.players },
    { id: 'challenges', label: t.challenges, authOnly: true },
  ];
  const topExtraTabs: Array<{ id: 'tasks' | 'community'; label: string }> = [
    { id: 'tasks', label: t.tasks },
    { id: 'community', label: t.community },
  ];

  const {
    state,
    gameTree,
    playerNames,
    myPlayer,
    pendingPlayerChoice,
    requiresPassword,
    user1Id,
    user2Id,
    isLoading,
    error,
    joinRoom,
    claimSeat,
    declineSeat,
    pollRoom,
    pollMessages,
    selectMarbleColor,
    selectedMarbleColor,
    handlePlacement,
    handleRingRemoval,
    handleCapture,
    selectRing,
    selectedRingId,
    highlightedCaptures,
    availableCaptureChains,
    sendMessage,
    currentNode,
    navigateToNode,
    messages,
    reset,
    rated,
    user1Rating,
    user2Rating,
    user1Country,
    user2Country,
    ratingDelta,
    winType,
    timeControlBaseMs,
    timeControlIncrementMs,
    clockP1Ms,
    clockP2Ms,
    clockRunningSince,
    firstMoveDeadline,
    surrender,
    addTime,
    cancelGame,
    isAnalyzing,
    analysisState,
    analysisStartNodeId,
    analysisCurrentNode,
    lastLiveMergeAt,
    enterAnalysis,
    exitAnalysis,
    analysisSelectMarbleColor,
    analysisSelectRing,
    analysisHandlePlacement,
    analysisHandleRingRemoval,
    analysisHandleCapture,
    analysisNavigateToNode,
    analysisGameTree,
    deleteAnalysisBranch,
    premoves,
    premoveNotice,
    armAnalysisSubtree,
    clearPremoves,
    pendingMove,
    confirmPendingMove,
    cancelPendingMove,
    tournamentId,
    berserk,
  } = useRoomStore();
  const [seatPassword, setSeatPassword] = useState('');
  const [seatError, setSeatError] = useState('');
  const [joiningSeat, setJoiningSeat] = useState(false);
  useEffect(() => {
    setSeatPassword('');
    setSeatError('');
  }, [roomId, pendingPlayerChoice]);
  const { user } = useAuthStore();
  const isAuthed = !!user;

  useEffect(() => {
    if (roomId) {
      joinRoom(roomId, { watchOnly });
    }
    return () => reset();
  }, [roomId, watchOnly, user?.id]);

  useEffect(() => {
    const interval = setInterval(() => {
      pollRoom();
      pollMessages();
    }, 2000);
    return () => clearInterval(interval);
  }, [pollRoom, pollMessages]);

  // Toast when a live move arrives during analysis. Tracked via a timestamp
  // bumped by pollRoom; we compare against the last-seen value to ignore the
  // initial load and to fire only on actual change.
  const [liveMoveToast, setLiveMoveToast] = useState(false);
  const prevLiveMergeRef = useRef(lastLiveMergeAt);
  useEffect(() => {
    if (lastLiveMergeAt !== prevLiveMergeRef.current && lastLiveMergeAt > 0 && isAnalyzing) {
      setLiveMoveToast(true);
      const timer = setTimeout(() => setLiveMoveToast(false), 3000);
      prevLiveMergeRef.current = lastLiveMergeAt;
      return () => clearTimeout(timer);
    }
    prevLiveMergeRef.current = lastLiveMergeAt;
  }, [lastLiveMergeAt, isAnalyzing]);

  // Toast when the server reports a pre-move event (auto-fired / pruned).
  // Deduped by the notice's `at` timestamp.
  const [premoveToast, setPremoveToast] = useState<string | null>(null);
  // Styled pre-move dialog (replaces window.alert/confirm). When `confirmLabel`
  // is set it's a confirm; otherwise a plain notice.
  const [premoveDialog, setPremoveDialog] = useState<
    { message: string; confirmLabel?: string; onConfirm?: () => void | Promise<void> } | null
  >(null);
  const prevNoticeAtRef = useRef<number>(0);
  // Show the toast only when a genuinely new notice arrives (keyed by `at`).
  // Polling re-delivers the same notice object, so guard on `at`.
  useEffect(() => {
    if (!premoveNotice || premoveNotice.at === prevNoticeAtRef.current) return;
    prevNoticeAtRef.current = premoveNotice.at;
    setPremoveToast(
      premoveNotice.type === 'fired'
        ? t.premoveFiredToast.replace('{move}', premoveNotice.notation || '')
        : t.premovePrunedToast
    );
  }, [premoveNotice, t]);
  // Auto-hide is tied to the toast itself (not to premoveNotice), so repeated
  // polls that re-deliver the same notice can't cancel the timer and leave it stuck.
  useEffect(() => {
    if (!premoveToast) return;
    const timer = setTimeout(() => setPremoveToast(null), 6000);
    return () => clearTimeout(timer);
  }, [premoveToast]);

  const isTimedGame = timeControlBaseMs != null;
  const captureSteps = useCaptureSteps(availableCaptureChains);
  // Stepping through a multi-jump capture in the move list: show the position
  // after `step` jumps (parent position + those jumps), read-only.
  const activeNode = isAnalyzing && analysisCurrentNode ? analysisCurrentNode : currentNode;
  const subStep = useActiveCaptureStep(activeNode);
  const subStepBase = useMemo(
    () => (subStep && activeNode.parent
      ? rebuildRoomState(activeNode.parent, state.boardSize, useRoomStore.getState().roomSetup)
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subStep?.step, activeNode],
  );

  const copyLink = () => {
    const url = window.location.href;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Whole game for "save to study": the analysis tree (main line + my
  // variations) when analyzing, else the live game; opens on the viewed move.
  const getStudyGame = () => {
    const rs = useRoomStore.getState();
    const useAnalysis = rs.isAnalyzing && rs.analysisGameTree;
    return {
      startState: rs.roomSetup ?? createInitialState(state.boardSize),
      root: useAnalysis ? rs.analysisGameTree! : rs.gameTree,
      currentNodeId: (useAnalysis ? rs.analysisCurrentNode : rs.currentNode)?.id,
    };
  };

  const getZip = () => stateToZip(state);
  const getZen = () => {
    const start = createInitialState(state.boardSize);
    const result = state.winner === 'player1' ? '1-0' : state.winner === 'player2' ? '0-1' : '*';
    return treeToZen(start, gameTree, {
      Player1: playerNames.player1,
      Player2: playerNames.player2,
      Result: result,
    });
  };

  const canUndoOwnLastMove = () => {
    if (!myPlayer || !currentNode.parent || !!state.winner) return false;
    const myPlayerStr = myPlayer === 1 ? 'player1' : 'player2';
    return currentNode.player === myPlayerStr;
  };

  const isSpectator = !myPlayer;
  const isCancelled = state.winner === 'cancelled';
  const safePlayerNames = playerNames || { player1: 'Player 1', player2: 'Player 2' };
  // Captures reflect whichever state the board is showing: live state normally,
  // analysis state while exploring variants.
  const activeCapturesSrc = isAnalyzing && analysisState ? analysisState.captures : state.captures;
  const safeCaptures = activeCapturesSrc || { player1: { white: 0, gray: 0, black: 0 }, player2: { white: 0, gray: 0, black: 0 } };
  const winnerName = isCancelled ? '' : (state.winner === 'player1' ? safePlayerNames.player1 : safePlayerNames.player2);
  const winnerWinType = state.winner && !isCancelled ? (winType || (state.captures ? getWinType(state, state.winner as import('../../game/types').Player) : null)) : null;
  const canCancel = !isSpectator && !state.winner && (state.moveNumber ?? 0) <= 2;

  const LOW_TIME_THRESHOLD_MS = 20 * 1000;

  // While a correspondence move is awaiting confirmation it hasn't been sent, so
  // for clock purposes it's still the mover's turn — the board `state` has already
  // flipped currentPlayer to the opponent (local preview), so revert that here.
  // This keeps the opponent's clock frozen until the move is actually confirmed.
  const clockTurnPlayer: 'player1' | 'player2' =
    pendingMove && myPlayer != null
      ? (myPlayer === 1 ? 'player1' : 'player2')
      : state.currentPlayer;

  const getDisplayClockMs = (player: 'player1' | 'player2'): number | null => {
    if (!isTimedGame || timeControlBaseMs == null) return null;
    const base = player === 'player1'
      ? (clockP1Ms ?? timeControlBaseMs)
      : (clockP2Ms ?? timeControlBaseMs);

    if (state.winner || !clockRunningSince || clockTurnPlayer !== player) {
      return Math.max(0, base);
    }

    const elapsed = Math.max(0, clockNowMs - clockRunningSince);
    return Math.max(0, base - elapsed);
  };

  const p1ClockMs = getDisplayClockMs('player1');
  const p2ClockMs = getDisplayClockMs('player2');

  // Opening phase: the clock waits for both first moves; the side to move has
  // until `firstMoveDeadline` or the server aborts the game.
  const firstMoveMsLeft = firstMoveDeadline != null && !clockRunningSince && !state.winner
    ? Math.max(0, firstMoveDeadline - clockNowMs)
    : null;
  const isMyFirstMove = myPlayer != null && state.currentPlayer === (myPlayer === 1 ? 'player1' : 'player2');
  const timeControlLabel = formatTimeControl(t, timeControlBaseMs, timeControlIncrementMs);

  // In analysis mode, the board mirrors `analysisState`; otherwise the live state.
  const boardState = isAnalyzing && analysisState ? analysisState : state;
  // Correspondence games are marked with incrementMs === -1 (clock resets each turn).
  // BIGINT columns come back as strings from node-postgres, so coerce.
  const isCorrespondence = timeControlIncrementMs != null && Number(timeControlIncrementMs) === -1;
  const formatClock = (ms: number) => formatMatchClock(t, ms, isCorrespondence);

  const remaining = firstMoveMsLeft ?? (clockTurnPlayer === 'player1' ? p1ClockMs : p2ClockMs);
  const tick = remaining != null && remaining < 10000 ? 100 : 500;
  useEffect(() => {
    if (state.winner || (!clockRunningSince && !firstMoveDeadline)) return;
    setClockNowMs(Date.now());
    const timer = setInterval(() => setClockNowMs(Date.now()), tick);
    return () => clearInterval(timer);
  }, [clockRunningSince, firstMoveDeadline, state.winner, tick]);

  // While a move awaits confirmation the turn isn't finished, so the highlight and
  // "whose turn" label stay on the mover (me) even though the board preview has
  // already flipped currentPlayer to the opponent. NOTE: this is display-only — it
  // must NOT feed `isMyTurn`, which gates board interaction (a second move is
  // correctly blocked while pending).
  const displayTurnPlayer: 'player1' | 'player2' =
    pendingMove && myPlayer != null
      ? (myPlayer === 1 ? 'player1' : 'player2')
      : boardState.currentPlayer;


  // "Give opponent more time": only in an ongoing timed game, only as a seated
  // player, and only ever applied to the opponent's clock (never your own).
  const canGiveTime = isTimedGame && !state.winner && !isSpectator && !isAnalyzing && !pendingMove;
  const addTimeLabel = isCorrespondence ? t.addTimeCorr : t.addTimeBlitz;
  const addTimeHint = `${t.addTime} (${addTimeLabel})${firstMoveMsLeft != null ? ' ' + t.addTimeOpeningHint : ''}`;
  const handleAddTime = async () => {
    if (addTimeCooldown) return;
    setAddTimeCooldown(true);
    try {
      await addTime();
    } finally {
      setTimeout(() => setAddTimeCooldown(false), 3000);
    }
  };

  const myPlayerStr = myPlayer === 1 ? 'player1' : 'player2';

  // The plan is rooted at the LIVE position (the analysis node at the live
  // game's depth), so moves already played in the game drop out of the plan
  // instead of lingering. Variations under it render as a navigable tree.
  const analysisAnchor = isAnalyzing && analysisGameTree
    ? mainLineNodeAtDepth(analysisGameTree, nodeDepth(currentNode))
    : null;
  const analysisPlanNodes = analysisAnchor ? analysisAnchor.children.filter(c => c.move) : [];

  // Snapshot every variation built in the analysis board into the pre-move tree
  // (the "build on the board, then arm" flow). Replaces whatever was armed.
  // When my own move leads the plan, confirm and play it live before arming.
  const handleArmSubtree = async () => {
    const res = await armAnalysisSubtree(false);
    if (res.ok) {
      if (res.droppedMyAlternatives) setPremoveDialog({ message: t.armDroppedAlternatives });
      return;
    }
    if (res.reason === 'ownMoveFirst') {
      setPremoveDialog({
        message: t.confirmPlayOwnMove.replace('{move}', res.firstMoveNotation || ''),
        confirmLabel: t.playAndArm,
        onConfirm: async () => {
          const r2 = await armAnalysisSubtree(true);
          if (r2.ok && r2.droppedMyAlternatives) setPremoveDialog({ message: t.armDroppedAlternatives });
          else if (!r2.ok && r2.reason === 'incompleteMove') setPremoveDialog({ message: t.armIncompleteMove });
        },
      });
      return;
    }
    if (res.reason === 'incompleteMove') {
      setPremoveDialog({ message: t.armIncompleteMove });
      return;
    }
    setPremoveDialog({ message: t.armNothingToArm });
  };
  const effectiveSelectRing = isAnalyzing ? analysisSelectRing : selectRing;
  const effectiveHandlePlacement = isAnalyzing ? analysisHandlePlacement : handlePlacement;
  const effectiveHandleRingRemoval = isAnalyzing ? analysisHandleRingRemoval : handleRingRemoval;
  const effectiveHandleCapture = isAnalyzing ? analysisHandleCapture : handleCapture;

  // Plan tab — pre-moves panel — only available to correspondence participants in analysis.
  const planTabAvailable = isCorrespondence && !isSpectator && isAnalyzing;
  useEffect(() => {
    if (planTabAvailable) {
      setRightTab('plan');
    } else {
      setRightTab('moves');
      setMobileTab(prev => (prev === 'plan' ? 'game' : prev));
    }
  }, [planTabAvailable]);

  // Recursively renders the analysis variation tree: navigable (click = jump to
  // that position), current node highlighted, each branch removable. This is the
  // single place branches live — the top strip stays a clean linear line.
  const renderAnalysisNodes = (nodes: GameNode[], depth: number): JSX.Element[] =>
    nodes
      .filter(n => n.move)
      .map(n => {
        const isOpponent = n.player !== myPlayerStr;
        const isCurrent = n.id === analysisCurrentNode?.id;
        return (
          <div key={n.id}>
            <div className="flex items-center gap-1" style={{ paddingLeft: depth * 12 }}>
              <span
                onClick={() => analysisNavigateToNode(n)}
                className={`flex-1 min-w-0 font-mono text-[11px] leading-snug cursor-pointer rounded px-1 ${
                  isCurrent
                    ? 'bg-blue-500 text-white'
                    : isOpponent
                    ? 'text-gray-500 dark:text-gray-400 italic hover:bg-gray-200 dark:hover:bg-gray-700'
                    : 'text-blue-700 dark:text-blue-300 font-semibold hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {isOpponent ? '⟵ ' : '⟶ '}{n.notation}
              </span>
              <button
                type="button"
                onClick={() => deleteAnalysisBranch(n.id)}
                title={t.deleteVariant}
                className="flex-shrink-0 text-red-500 hover:text-red-600 px-1"
              >
                <X size={18} />
              </button>
            </div>
            {n.children.length > 0 && renderAnalysisNodes(n.children, depth + 1)}
          </div>
        );
      });

  const preMovesPanelContent = (
    <div className="h-full overflow-y-auto p-3">
      <button
        type="button"
        onClick={handleArmSubtree}
        className="w-full px-3 py-2 rounded bg-green-500 hover:bg-green-600 text-white font-bold text-sm flex items-center justify-center gap-1.5"
      >
        <Zap size={15} className="inline mr-1.5" />{t.armFromAnalysis}
      </button>
      <div className="mt-1.5 text-[10px] text-gray-500 dark:text-gray-400 leading-snug">
        {t.armFromAnalysisHint}
      </div>

      <div className="mt-3">
        {analysisPlanNodes.length === 0 ? (
          <div className="text-xs text-gray-500 dark:text-gray-400 italic">{t.planBuildHint}</div>
        ) : (
          <div className="space-y-0.5">{renderAnalysisNodes(analysisPlanNodes, 0)}</div>
        )}
      </div>

      {premoves && premoves.children.length > 0 && (
        <div className="mt-3 flex items-center justify-between border-t border-gray-200 dark:border-gray-700 pt-2">
          <span className="text-[11px] text-green-600 dark:text-green-400 font-medium">
            <Zap size={15} className="inline mr-1.5" />{t.premoveArmedCount.replace('{n}', String(premoves.children.length))}
          </span>
          <button
            type="button"
            onClick={() => clearPremoves()}
            className="text-[10px] text-red-500 hover:text-red-600"
          >
            {t.clearAllVariants}
          </button>
        </div>
      )}

      <div className="mt-3 text-[10px] text-gray-500 dark:text-gray-400 leading-snug">
        <div>⟵ — {t.opponentTurn.toLowerCase()}</div>
        <div>⟶ — {t.yourTurn.toLowerCase()}</div>
        <div className="mt-1">{t.premovesHint}</div>
      </div>
    </div>
  );

  const validRemovableRings = boardState.phase === 'ringRemoval'
    ? getValidRemovableRings(boardState.rings)
    : [];

  // ---- Mobile compact strips ----
  // Determine which slot is "top" (opponent's view) and which is "bottom" (your view).
  // Spectators default to player1 top / player2 bottom (chess-board convention).
  const topSlot: 'player1' | 'player2' = myPlayer === 1 ? 'player2' : 'player1';
  const bottomSlot: 'player1' | 'player2' = topSlot === 'player1' ? 'player2' : 'player1';
  const topClockMs = topSlot === 'player1' ? p1ClockMs : p2ClockMs;
  const bottomClockMs = bottomSlot === 'player1' ? p1ClockMs : p2ClockMs;
  const topRating = topSlot === 'player1' ? user1Rating : user2Rating;
  const bottomRating = bottomSlot === 'player1' ? user1Rating : user2Rating;
  const topCountry = topSlot === 'player1' ? user1Country : user2Country;
  const bottomCountry = bottomSlot === 'player1' ? user1Country : user2Country;
  const topUserId = topSlot === 'player1' ? user1Id : user2Id;
  const bottomUserId = bottomSlot === 'player1' ? user1Id : user2Id;
  const isMyTurn = !state.winner && !isSpectator && state.currentPlayer === bottomSlot;

  const viewingHistory = !isAnalyzing && (currentNode.id !== findDeepestMainLine(gameTree).id || !!subStep);
  const canPlay = !subStep && !pendingMove && (isAnalyzing || (isMyTurn && !viewingHistory));
  const visibleChat = desktop ? rightTab === 'chat' : mobileTab === 'chat';
  const latestId = messages[messages.length - 1]?.id ?? 0;
  useEffect(() => { setReadThrough(0); }, [roomId]);
  useEffect(() => {
    if (visibleChat) setReadThrough(latestId);
  }, [visibleChat, latestId]);
  const unread = visibleChat ? 0 : messages.filter(m => m.id > readThrough && m.playerIndex !== myPlayer).length;
  const chatLabel = <>{t.chat}{unread > 0 && <span className="ml-1 px-1.5 rounded-full bg-red-600 text-white text-xs">{unread}</span>}</>;

  const renderPlayer = (
    slot: 'player1' | 'player2',
    clock: number | null,
    rating: number | null | undefined,
    country: string | null | undefined,
    userId: number | null | undefined,
  ) => (
    <PlayerBar name={safePlayerNames[slot]} captures={safeCaptures[slot]}
      active={!boardState.winner && displayTurnPlayer === slot}
      mine={!isSpectator && slot === bottomSlot}
      vacant={!userId && !state.winner && !isAnalyzing}
      country={country} rating={rating} delta={rated && state.winner ? ratingDelta?.[slot] : null}
      clock={clock != null ? formatClock(clock) : undefined}
      urgent={clock != null && clock <= LOW_TIME_THRESHOLD_MS}
      clockAction={slot === topSlot && canGiveTime && (
        <button type="button" onClick={handleAddTime} disabled={addTimeCooldown}
          className="match-give-time" title={addTimeHint} aria-label={addTimeHint}>
          {isCorrespondence ? <>
            <span className="sm:hidden">+1 {t.clockDays}</span>
            <span className="hidden sm:inline">{addTimeLabel}</span>
          </> : addTimeLabel}
        </button>
      )}
      onProfile={isAuthed && userId ? () => setSelectedPlayerId(userId) : undefined}
    />
  );

  const liveActions = !state.winner && !isSpectator && !isAnalyzing;
  const canAnalyze = isAuthed && isCorrespondence && !isAnalyzing;
  const canUndoAnalysis = isAnalyzing && analysisCurrentNode?.parent && analysisCurrentNode.id !== analysisStartNodeId;
  const actions = !pendingMove && (liveActions || canAnalyze || canUndoAnalysis) && (
    <div className="match-toolbar">
      {liveActions && <>
        <button type="button" onClick={() => sendMessage('[UNDO_REQUEST]')}
          disabled={viewingHistory || !canUndoOwnLastMove()} title={t.undo} aria-label={t.undo}>
          <Undo2 size={18} /><span className="lg:hidden">{t.undo}</span>
        </button>
      </>}
      {canAnalyze && <button type="button" onClick={enterAnalysis} title={t.analysis} aria-label={t.analysis}>
        <FlaskConical size={17} />{t.analysis}
      </button>}
      {canUndoAnalysis && (
        <button type="button" onClick={() => analysisCurrentNode.parent && analysisNavigateToNode(analysisCurrentNode.parent)}>
          <Undo2 size={17} />{t.undoMove}
        </button>
      )}
      {liveActions && <button type="button" onClick={() => setShowSurrenderConfirm(true)}
        title={t.surrender} aria-label={t.surrender} className="match-surrender text-red-600 dark:text-red-400">
        <Flag size={17} /><span className="lg:hidden">{t.surrender}</span>
      </button>}
    </div>
  );

  const handleRingClick = (ringId: string) => {
    if (boardState.winner || !canPlay) return;

    const ring = boardState.rings.get(ringId);
    if (!ring || ring.isRemoved) return;

    if (boardState.phase === 'ringRemoval') {
      if (validRemovableRings.includes(ringId)) {
        effectiveHandleRingRemoval(ringId);
      }
    } else if (boardState.phase === 'capture') {
      // Jump-by-jump: each click lands one jump; the last one submits the chain.
      const step = captureSteps.click(ringId);
      if (step?.kind === 'complete') {
        effectiveHandleCapture(step.chain);
        return;
      }
      if (step) return;
      if (ring.marble) {
        effectiveSelectRing(ringId);
      }
    } else if (boardState.phase === 'placement') {
      if (!ring.marble && selectedMarbleColor) {
        effectiveHandlePlacement(ringId);
      } else if (!ring.marble) {
        effectiveSelectRing(ringId);
      }
    }
  };

  const handleMobileMenuAction = (tabId: string) => {
    setShowMobileHeaderMenu(false);
    if (tabId === 'rules') {
      setShowRulesModal(true);
      return;
    }
    navigate('/');
  };

  if (isLoading) {
    return (
      <div className="theme-page min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">
        <div className="text-xl text-gray-600 dark:text-gray-400">{t.loading}</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="theme-page min-h-screen flex flex-col items-center justify-center bg-gray-100 dark:bg-gray-900 gap-4">
        <div className="text-xl text-red-500">{error}</div>
        <button
          onClick={() => navigate('/')}
          className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
        >
          {t.backToMenu}
        </button>
      </div>
    );
  }

  // Arena berserk: available only before you've made your first move.
  const myBerserked = berserk ? (myPlayer === 1 ? berserk.player1 : myPlayer === 2 ? berserk.player2 : false) : false;
  const canBerserk =
    !!tournamentId && !state.winner && !!myPlayer && !myBerserked && !isAnalyzing &&
    (myPlayer === 1 ? state.moveNumber === 1 : state.moveNumber <= 2);
  const handleBerserk = async () => {
    if (!roomId || berserking) return;
    setBerserking(true);
    try { await berserkRoom(roomId); await pollRoom(); } catch { /* ignore */ } finally { setBerserking(false); }
  };

  return (
    <div className="theme-page theme-game h-screen h-[100dvh] overflow-hidden bg-gray-100 dark:bg-gray-900 flex flex-col overflow-x-hidden">
      {/* Arena: berserk prompt (pre-first-move) / back-to-arena (game over) */}
      {tournamentId && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 pointer-events-none">
          {canBerserk && (
            <button
              onClick={handleBerserk}
              disabled={berserking}
              title={t.arenaBerserkHint}
              className="pointer-events-auto px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-bold shadow-lg animate-pulse"
            >
              <Zap size={15} className="inline mr-1.5" />{t.arenaBerserkBtn}
            </button>
          )}
          {state.winner && (
            <button
              onClick={() => navigate(`/tournaments/${tournamentId}`)}
              className="pointer-events-auto px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-lg"
            >
              ← {t.arenaBackToArena}
            </button>
          )}
        </div>
      )}
      {/* Header */}
      <header className="theme-header relative z-50 shrink-0 bg-white dark:bg-gray-800 shadow-sm px-3 py-2 md:px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2">
          <div className="flex min-w-0 items-center gap-2 md:gap-4">
            <button
              type="button"
              onClick={() => setShowMobileHeaderMenu((prev) => !prev)}
              className="md:hidden px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg"
              title={showMobileHeaderMenu ? t.closeMenu : t.openMenu}
            >
              {showMobileHeaderMenu ? <X size={19} /> : <Menu size={19} />}
            </button>
            <button
              onClick={() => navigate('/')}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 whitespace-nowrap"
              aria-label={t.roomMenu}
            >
              ← <span className="hidden min-[370px]:inline">{t.roomMenu}</span>
            </button>
            {tournamentId && (
              <button
                onClick={() => navigate(`/tournaments/${tournamentId}`)}
                title={t.arenaBackToArena} className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 text-sm font-semibold whitespace-nowrap"
              >
                <Trophy size={15} className="inline md:mr-1.5" /><span className="hidden md:inline">{t.arenaBackToArena}</span>
              </button>
            )}
            <h1 className="text-lg md:text-xl font-bold text-gray-800 dark:text-gray-200">
              ZÈRTZ<span className="hidden sm:inline"> Online</span>
            </h1>
            <span
              title={timeControlLabel}
              className="px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200"
            >
              <Clock3 size={14} className="inline mr-1.5" />
              <span className="hidden md:inline">{timeControlLabel}</span>
              <span className="md:hidden">{formatTimeControlShort(timeControlBaseMs, timeControlIncrementMs)}</span>
            </span>
          </div>

          <div className="hidden lg:flex gap-2 items-center text-sm text-gray-500 dark:text-gray-400">
            <span>{t.boardLabel} · {state.boardSize}</span>
            <span>·</span>
            <span>{rated ? t.lobbyRated : t.lobbyUnrated}</span>
          </div>
          <div className="hidden md:flex col-start-2 lg:col-start-3 items-center gap-2">
            <button
              onClick={() => setShowRulesModal(true)}
              className="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
            >
              <BookOpen size={15} className="inline mr-1.5" />{t.roomRules}
            </button>
            <button
              onClick={toggleDarkMode}
              className="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
              title={isDarkMode ? t.lightMode : t.darkMode}
            >
              {isDarkMode ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
          <MoreGameActions getZip={getZip} getZen={getZen}>
            <button type="button" onClick={copyLink}
              className="w-full min-h-11 px-3 py-2 text-left rounded-lg text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700">
              {copied ? t.copied : <span className="inline-flex items-center gap-1.5"><Link2 size={14} />{t.copyRoomLink}</span>}
            </button>
            {isAuthed && <SaveToStudy state={boardState} getGame={getStudyGame}
              className="w-full min-h-11 px-3 py-2 text-left rounded-lg text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700" />}
            {canCancel && <button type="button" onClick={() => cancelGame()}
              className="w-full min-h-11 px-3 py-2 text-left rounded-lg text-sm text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-gray-700">
              <X size={15} className="inline mr-1.5" />{t.cancelGame}
            </button>}
          </MoreGameActions>
        </div>
      </header>

      {showMobileHeaderMenu && (
        <div className="md:hidden px-3 pb-3 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
          <div className="space-y-2">
            {navTabs
              .filter((tab) => !tab.authOnly || user)
              .map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleMobileMenuAction(tab.id)}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm font-semibold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-700"
                >
                  {tab.label}
                </button>
              ))}
            {topExtraTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 border border-dashed border-gray-300 dark:border-gray-600"
              >
                {tab.label}
              </button>
            ))}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setShowMobileHeaderMenu(false);
                  setShowRulesModal(true);
                }}
                className="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg"
              >
                <BookOpen size={15} className="inline mr-1.5" />{t.roomRules}
              </button>
              <button
                onClick={copyLink}
                className="px-3 py-1.5 text-sm bg-green-500 text-white rounded-lg"
              >
                {copied ? t.copied : <span className="inline-flex items-center gap-1.5"><Link2 size={14} />{t.copyRoomLink}</span>}
              </button>
              <button
                onClick={() => {
                  setShowMobileHeaderMenu(false);
                  setMobileTab('chat');
                }}
                className="px-3 py-1.5 text-sm bg-blue-500 text-white rounded-lg"
              >
                <MessageCircle size={15} className="inline mr-1.5" />{t.chat}
              </button>
            </div>
          </div>
        </div>
      )}

      <MatchLayout
        top={renderPlayer(topSlot, topClockMs, topRating, topCountry, topUserId)}
        bottom={renderPlayer(bottomSlot, bottomClockMs, bottomRating, bottomCountry, bottomUserId)}
        reserve={<MarbleSelector panel compact state={boardState} readOnly={!canPlay}
          selectedColor={selectedMarbleColor}
          onSelect={isAnalyzing ? analysisSelectMarbleColor : selectMarbleColor} />}
        status={<>
          {/* Game result (replaces the old blocking winner popup) */}
          {state.winner && !isAnalyzing && !pendingMove && (
            <GameResultBar
              cancelled={isCancelled}
              title={isCancelled ? (winType === 'aborted' ? t.gameAborted : t.gameCancelled) : winnerName}
              subtitle={isCancelled ? (winType === 'aborted' ? t.abortedStatus : t.cancelledStatus) : `${t.gameOver} · ${getWinTypeLabel(t, winnerWinType)}`}
            />
          )}
          {/* First-move abort countdown (all sizes) */}
          {firstMoveMsLeft != null && !isAnalyzing && (
            <div className={`mx-3 mt-1 px-3 py-1.5 rounded-lg text-center text-xs sm:text-sm font-medium border ${
              isMyFirstMove
                ? 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-700 text-red-700 dark:text-red-200'
                : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
            }`}>
              <span className="lg:hidden">{t.firstMoveShort}</span>
              <span className="hidden lg:inline">{isMyFirstMove ? t.firstMoveYou : t.firstMoveOpponent}</span>{' '}
              <span className="font-mono font-bold">{formatClock(firstMoveMsLeft)}</span>
            </div>
          )}
          {!pendingMove && (firstMoveMsLeft == null || isMyTurn || isAnalyzing || viewingHistory || isSpectator) && <BoardGuidance
            state={boardState}
            selectedColor={selectedMarbleColor}
            continuingCapture={captureSteps.path.length > 0}
            history={viewingHistory}
            analysis={isAnalyzing}
            yourTurn={isMyTurn}
            waiting={isSpectator ? t.youAreSpectator : !isMyTurn ? (topUserId ? t.opponentTurn : t.lobbyWaiting) : undefined}
            onReturn={() => {
              if (isAnalyzing) exitAnalysis();
              const latest = findDeepestMainLine(gameTree);
              if (latest.id === currentNode.id) useCaptureStepView.getState().show(null, null);
              else navigateWhole(latest, navigateToNode);
            }}
          />}
          {pendingMove && !isAnalyzing && (
          <div className="match-confirm flex flex-wrap justify-center items-center gap-2 bg-white dark:bg-gray-800 border border-emerald-500 rounded-xl p-2 animate-[fadeInScale_150ms_ease-out]">
            <span className="text-base lg:text-lg font-semibold text-gray-900 dark:text-gray-50 text-center">
              <span className="lg:hidden">{pendingMove.notation}</span>
              <span className="hidden lg:inline">{t.confirmSendMove.replace('{move}', pendingMove.notation)}</span>
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => cancelPendingMove()}
                className="px-5 py-2 rounded-full text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => confirmPendingMove()}
                className="px-6 py-2 rounded-full text-sm font-bold text-white bg-green-500 hover:bg-green-600 shadow-lg shadow-green-500/30"
              >
                {t.sendMove}
              </button>
            </div>
          </div>
          )}
        </>}
        locked={!!pendingMove}
        navigation={
          <MoveNavButtons
            root={isAnalyzing && analysisGameTree ? analysisGameTree : gameTree}
            current={activeNode}
            navigate={isAnalyzing ? analysisNavigateToNode : navigateToNode}
          />
        }
        history={<OnlineMoveHistory locked={!!pendingMove} />}
        actions={actions}
        tabs={
          <div className="flex gap-1 p-1.5">
            {(['moves','chat','info','plan'] as const).map(tab => {
              if (tab === 'plan' && !planTabAvailable) return null;
              return (
                <button key={tab} type="button" aria-pressed={tab === rightTab}
                  onClick={() => setRightTab(tab)}
                  className={`flex-1 rounded-lg py-2 text-sm font-semibold ${tab === rightTab
                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100'
                    : 'text-gray-500 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
                  {tab === 'moves' ? t.matchMoves : tab === 'chat' ? chatLabel : tab === 'plan' ? t.tabPlan : t.matchInfo}
                </button>
              );
            })}
          </div>
        }
        chat={desktop && <ChatPanel visible={rightTab === 'chat'} />}
        showChat={desktop && rightTab === 'chat'}
        sideContent={desktop && (
          rightTab === 'plan' && planTabAvailable ? preMovesPanelContent :
          rightTab === 'info' ? (
            <div className="p-4 text-sm space-y-3">
              <h3 className="font-bold">{t.matchGame} #{roomId}</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-2 [&>dt]:text-gray-500 dark:[&>dt]:text-gray-400 [&>dd]:text-right">
                <dt>{t.boardLabel}</dt><dd>{state.boardSize}</dd>
                <dt>{t.timeControl}</dt><dd>{timeControlLabel}</dd>
                <dt>{t.gameType}</dt><dd>{rated ? t.lobbyRated : t.lobbyUnrated}</dd>
              </dl>
              <button type="button" onClick={copyLink} className="w-full p-2 rounded-lg bg-gray-100 dark:bg-gray-700">
                <Link2 size={15} className="inline mr-2" />{copied ? t.copied : t.copyRoomLink}
              </button>
              <NotationButtons getZip={getZip} getZen={getZen} />
              {isAuthed && <SaveToStudy state={boardState} getGame={getStudyGame} />}
              {isAnalyzing && <OpeningExplorerPanel />}
            </div>
          ) : null)}
        mobileTools={!desktop && <>
          {mobileTab !== 'game' && <button type="button" onClick={() => setMobileTab('game')}>
            <CircleDot size={17} />{t.tabPlay}
          </button>}
          {planTabAvailable && <button type="button" aria-pressed={mobileTab === 'plan'} onClick={() => setMobileTab('plan')}>
            <Zap size={17} />{t.tabPlan}
          </button>}
          <button type="button" aria-pressed={mobileTab === 'chat'} onClick={() => setMobileTab('chat')}>
            <MessageCircle size={17} /><span>{chatLabel}</span>
          </button>
        </>}
        mobileOverlay={!desktop && mobileTab !== 'game' && (
          <div className="match-card min-h-0 flex-1 overflow-hidden">
            {mobileTab === 'chat' ? <ChatPanel /> : preMovesPanelContent}
          </div>
        )}
      >
              <HexBoard
                fitContainer
                state={subStepBase ?? boardState}
                onRingClick={subStepBase ? noop : handleRingClick}
                selectedRingId={subStep && subStepBase ? subStep.jumps[subStep.step - 1].to : captureSteps.position ?? selectedRingId}
                highlightedCaptures={subStepBase ? [] : availableCaptureChains.length ? captureSteps.nextJumps : highlightedCaptures}
                capturePath={subStep && subStepBase ? subStep.jumps.slice(0, subStep.step) : captureSteps.path}
                validRemovableRings={subStepBase ? [] : validRemovableRings}
                drawable
                lastMove={activeNode?.move}
                fadeLastMoveTrace={activeNode.children.length === 0}
              />
      </MatchLayout>

      {showSurrenderConfirm && (
        <div className="fixed inset-0 bg-black/50 z-[70] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-sm w-full overflow-hidden">
            <div className="p-4 border-b dark:border-gray-700">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">{t.confirmSurrenderTitle}</h2>
              <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{t.confirmSurrenderText}</p>
            </div>
            <div className="p-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowSurrenderConfirm(false)}
                className="flex-1 py-2 px-4 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg font-semibold hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
              >
                {t.cancelAction}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowSurrenderConfirm(false);
                  await surrender();
                }}
                className="flex-1 py-2 px-4 bg-red-500 hover:bg-red-600 text-white rounded-lg font-semibold transition-colors"
              >
                {t.confirmAction}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPlayerId && (
        <PlayerProfileModal
          playerId={selectedPlayerId}
          onClose={() => setSelectedPlayerId(null)}
        />
      )}

      {pendingPlayerChoice && (
        <div className="fixed inset-0 bg-black/50 z-[80] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-sm w-full overflow-hidden">
            <form className="p-5 text-center" onSubmit={async e => {
              e.preventDefault();
              if (joiningSeat) return;
              setJoiningSeat(true);
              setSeatError('');
              const result = await claimSeat(requiresPassword ? seatPassword : undefined);
              setJoiningSeat(false);
              if (result !== 'ok') setSeatError(t[result]);
            }}>
              <CircleDot size={28} className="mx-auto mb-2" />
              <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-1">{t.joinSeatTitle}</h2>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-5">{t.joinSeatPrompt}</p>
              {requiresPassword && (
                <label className="block mb-4 text-sm text-left text-gray-800 dark:text-gray-100">
                  {t.roomPassword}
                  <input type="password" autoComplete="off" maxLength={24} required autoFocus
                    value={seatPassword} onChange={e => { setSeatPassword(e.target.value); setSeatError(''); }}
                    className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2" />
                </label>
              )}
              {seatError && <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-400">{seatError}</p>}
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={joiningSeat}
                  onClick={declineSeat}
                  className="flex-1 py-2 px-4 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg font-semibold hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                >
                  <Eye size={15} className="inline mr-1.5" />{t.watchGame}
                </button>
                <button
                  type="submit"
                  disabled={joiningSeat || (requiresPassword && !seatPassword.trim())}
                  className="disabled:opacity-50 flex-1 py-2 px-4 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-semibold transition-colors"
                >
                  <Play size={15} className="inline mr-1.5" />{t.joinAsPlayer}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {liveMoveToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 bg-amber-500 text-white rounded-lg shadow-lg text-sm font-medium animate-pulse pointer-events-none">
          <Zap size={16} className="inline mr-1.5" />{t.liveMoveDuringAnalysis}
        </div>
      )}

      {premoveToast && (
        <div className="fixed top-32 left-1/2 -translate-x-1/2 z-[90] max-w-[calc(100vw-2rem)] flex items-center gap-2 pl-4 pr-2 py-2 bg-indigo-600 text-white rounded-lg shadow-lg text-sm font-medium">
          <span className="min-w-0">{premoveToast}</span>
          <button
            type="button"
            onClick={() => setPremoveToast(null)}
            aria-label={t.close}
            className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded hover:bg-white/20 text-white/90 text-base leading-none"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {premoveDialog && (
        <div
          className="fixed inset-0 bg-black/50 z-[95] flex items-center justify-center p-4"
          onClick={() => setPremoveDialog(null)}
        >
          <div
            className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-sm w-full p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 mb-4">
              <Zap size={24} className="flex-shrink-0" />
              <p className="text-sm text-gray-800 dark:text-gray-200 leading-snug">{premoveDialog.message}</p>
            </div>
            <div className="flex justify-end gap-2">
              {premoveDialog.confirmLabel ? (
                <>
                  <button
                    type="button"
                    onClick={() => setPremoveDialog(null)}
                    className="px-3 py-1.5 rounded text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const fn = premoveDialog.onConfirm;
                      setPremoveDialog(null);
                      fn?.();
                    }}
                    className="px-4 py-1.5 rounded text-sm font-bold text-white bg-green-500 hover:bg-green-600"
                  >
                    {premoveDialog.confirmLabel}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setPremoveDialog(null)}
                  className="px-4 py-1.5 rounded text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700"
                >
                  OK
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* "Pre-move armed" indicator — shown while waiting on the opponent. */}
      {!isAnalyzing && !state.winner && !isSpectator && premoves && premoves.children.length > 0 &&
        state.currentPlayer !== myPlayerStr && (
        <div className="fixed bottom-24 lg:bottom-6 right-4 z-[80] px-3 py-1.5 bg-indigo-600/90 text-white rounded-full shadow-lg text-xs font-medium flex items-center gap-1 pointer-events-none">
          <Zap size={15} className="inline mr-1.5" />{t.premoveArmed}
        </div>
      )}

      {showRulesModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowRulesModal(false)}>
          <div
            className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b dark:border-gray-700 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t.gameRulesTitle}</h2>
              <button
                onClick={() => setShowRulesModal(false)}
                className="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto">
              <RulesContent />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
