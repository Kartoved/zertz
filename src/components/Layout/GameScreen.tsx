import MatchLayout from '../UI/MatchLayout';
import PlayerBar from '../UI/PlayerBar';
import MoreGameActions from '../UI/MoreGameActions';
import { createInitialState } from '../../game/GameEngine';
import { stateToZip } from '../../game/zip';
import { treeToZen } from '../../game/zen';
import BoardGuidance from '../UI/BoardGuidance';
import { navigateWhole, useCaptureStepView } from '../../store/captureStepView';
import { findDeepestMainLine } from '../../utils/gameTreeUtils';
import { useMemo, useState } from 'react';
import HexBoard from '../Board/HexBoard';
import MarbleSelector from '../UI/MarbleSelector';
import ControlPanel from '../UI/ControlPanel';
import MoveHistory from '../UI/MoveHistory';
import MoveNavButtons from '../UI/MoveNavButtons';
import RulesContent from '../UI/RulesContent';
import { useGameStore } from '../../store/gameStore';
import { useCaptureSteps } from '../Board/useCaptureSteps';
import { useActiveCaptureStep } from '../../store/captureStepView';
import { rebuildStateFromNode, rebuildStateFromNodeWithStart } from '../../utils/gameTreeUtils';
import { useUIStore } from '../../store/uiStore';
import { useAuthStore } from '../../store/authStore';
import { getWinType } from '../../game/GameEngine';
import { getWinTypeLabel, useI18n } from '../../i18n';
import GameResultBar from '../UI/GameResultBar';
import { ArrowLeft, BookOpen, Menu, Moon, Pause, Play, Sun, X } from 'lucide-react';

const noop = () => {};

export default function GameScreen() {
  const { t } = useI18n();
  const { state, playerNames, newGame, newBotGame, cancelGame, bots, botDelayMs, isBotThinking, botPaused, botStuck, toggleBotPause } = useGameStore();
  const { toggleDarkMode, isDarkMode, setScreen } = useUIStore();
  const { user } = useAuthStore();
  const [showRematchDialog, setShowRematchDialog] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showSurrenderConfirm, setShowSurrenderConfirm] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const { currentNode, gameTree, navigateToNode } = useGameStore();
  const { selectRing, handleCapture, selectedMarbleColor, selectedRingId, highlightedCaptures, availableCaptureChains } = useGameStore();
  const captureSteps = useCaptureSteps(availableCaptureChains);
  // Stepping through a multi-jump capture in the move list: show the position
  // after `step` jumps (parent position + those jumps), read-only.
  const subStep = useActiveCaptureStep(currentNode);
  const subStepBase = useMemo(
    () => {
      if (!subStep || !currentNode.parent) return null;
      const { customStart } = useGameStore.getState();
      return customStart
        ? rebuildStateFromNodeWithStart(customStart, currentNode.parent)
        : rebuildStateFromNode(currentNode.parent, state.boardSize);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subStep?.step, currentNode],
  );
  // Whose turn it is: a person's, or a bot's (then the board does not take clicks).
  const bottom = bots.player1 && !bots.player2 ? 'player2' : 'player1';
  const renderPlayer = (slot: 'player1' | 'player2') => (
    <PlayerBar name={playerNames[slot]} captures={state.captures[slot]} bot={!!bots[slot]}
      active={state.currentPlayer === slot && !state.winner}
      onRename={name => useGameStore.getState().setPlayerNames(
        slot === 'player1' ? name : playerNames.player1,
        slot === 'player2' ? name : playerNames.player2,
      )} />
  );
  const isBotTurn = !!bots[state.currentPlayer];
  const botVsBot = !!bots.player1 && !!bots.player2;
  // Jump-by-jump capture input; anything else goes to the store's selection logic.
  const handleRingClick = (ringId: string) => {
    if (isBotTurn) return;
    const step = captureSteps.click(ringId);
    if (step?.kind === 'complete') {
      handleCapture(step.chain);
      return;
    }
    if (step) return;
    selectRing(ringId);
  };
  const historyEnd = findDeepestMainLine(currentNode);
  const viewingHistory = historyEnd.id !== currentNode.id || !!subStep;
  const canCancelLocal = !state.winner && (state.moveNumber ?? 0) <= 2 && currentNode.children.length === 0;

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

  const handleMobileMenuAction = (tabId: string) => {
    setShowMobileMenu(false);
    if (tabId === 'rules') {
      setShowRulesModal(true);
      return;
    }
    setScreen('menu');
  };
  
  const isGameOver = state.phase === 'gameOver';

  // Bot-vs-bot: who is to move, pause/resume; also where a bot with no legal move says so.
  const botWatchControls = (
    <div className="space-y-2">
      {botStuck ? (
        <p className="text-sm text-amber-600 dark:text-amber-400">{t.botNoMove}</p>
      ) : (
        <div className={`flex items-center gap-2 py-1 text-sm text-indigo-600 dark:text-indigo-400 font-medium ${isBotThinking && !botPaused ? 'animate-pulse' : ''}`}>
          {state.currentPlayer === 'player1' ? playerNames.player1 : playerNames.player2}
        </div>
      )}
      {botVsBot && !botStuck && (
        <>
          <button
            onClick={toggleBotPause}
            className="inline-flex items-center justify-center gap-2 w-full py-2 rounded-lg text-sm font-semibold bg-indigo-500 hover:bg-indigo-600 text-white transition-colors"
          >
            {botPaused ? <Play size={16} /> : <Pause size={16} />}
            {botPaused ? t.botResume : t.botPause}
          </button>
          {botPaused && <p className="text-xs text-gray-500 dark:text-gray-400">{t.botPausedNote}</p>}
        </>
      )}
    </div>
  );
  const getZip = () => stateToZip(state);
  const getZen = () => treeToZen(useGameStore.getState().customStart ?? createInitialState(state.boardSize), gameTree, {
    Player1: playerNames.player1, Player2: playerNames.player2,
    Result: state.winner === 'player1' ? '1-0' : state.winner === 'player2' ? '0-1' : '*',
  });
  const secondaryActions = (
    <MoreGameActions getZip={getZip} getZen={getZen}>
      {canCancelLocal && !botVsBot && <button type="button" onClick={cancelGame}
        className="flex items-center gap-2 w-full min-h-11 px-3 py-2 text-left text-sm rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-gray-700">
        <X size={16} />
        {t.cancelGame}
      </button>}
    </MoreGameActions>
  );
  const isCancelled = state.winner === 'cancelled';
  const winType = state.winner && !isCancelled ? getWinType(state, state.winner as import('../../game/types').Player) : null;
  const winnerName = isCancelled ? '' : (state.winner === 'player1' ? playerNames.player1 : playerNames.player2);
  
  return (
    <div className="theme-page theme-game h-[100dvh] bg-gray-100 dark:bg-gray-900 flex flex-col overflow-hidden">
      {/* Header */}
      <header className="theme-header relative z-50 shrink-0 bg-white dark:bg-gray-800 shadow-sm px-3 py-2 md:px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-2 md:gap-4">
            <button
              type="button"
              onClick={() => setShowMobileMenu((prev) => !prev)}
              className="md:hidden px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg"
              title={showMobileMenu ? t.closeMenu : t.openMenu}
            >
              {showMobileMenu ? <X size={19} /> : <Menu size={19} />}
            </button>
            <button
              onClick={() => setScreen('menu')}
              className="inline-flex items-center gap-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <ArrowLeft size={17} />
              {t.roomMenu}
            </button>
            <h1 className="text-lg md:text-xl font-bold text-gray-800 dark:text-gray-200">
              ZÈRTZ
            </h1>
          </div>

          <div className="hidden lg:flex gap-2 items-center text-sm text-gray-500 dark:text-gray-400">
            <span>{t.boardLabel} · {state.boardSize}</span>
          </div>
          <div className="hidden md:flex col-start-2 lg:col-start-3 items-center gap-2">
            <button
              onClick={() => setShowRulesModal(true)}
              className="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
            >
              <BookOpen size={16} className="inline mr-1.5" />
              {t.rules}
            </button>
            <button
              onClick={toggleDarkMode}
              className="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
              title={isDarkMode ? t.lightMode : t.darkMode}
            >
              {isDarkMode ? <Sun size={17} className="inline" /> : <Moon size={17} className="inline" />}
            </button>
          </div>
          {secondaryActions}
        </div>
      </header>

      {showMobileMenu && (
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
                  setShowMobileMenu(false);
                  setShowRulesModal(true);
                }}
                className="flex-1 px-3 py-2 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg"
              >
                <BookOpen size={16} className="inline mr-1.5" />
              {t.rules}
              </button>
            </div>
          </div>
        </div>
      )}
      
      <MatchLayout
        top={renderPlayer(bottom === 'player1' ? 'player2' : 'player1')}
        bottom={renderPlayer(bottom)}
        reserve={<MarbleSelector panel compact readOnly={botVsBot || botStuck || isBotTurn || !!subStep} />}
        history={<MoveHistory />}
        navigation={<MoveNavButtons root={gameTree} current={currentNode} navigate={navigateToNode} />}
        status={<>
          {isGameOver && (
            <GameResultBar
              cancelled={isCancelled}
              title={isCancelled ? t.gameCancelled : winnerName}
              subtitle={isCancelled ? t.cancelledStatus : `${t.gameOver} · ${winType ? getWinTypeLabel(t, winType) : t.winUnknown}`}
              actions={
                <>
                  <button
                    onClick={() => setShowRematchDialog(true)}
                    className="px-3 py-1.5 text-sm bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg font-semibold transition-colors"
                  >
                    {t.rematch}
                  </button>
                  <button
                    onClick={() => setScreen('menu')}
                    className="px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg font-semibold hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                  >
                    {t.backToMenu}
                  </button>
                </>
              }
            />
          )}
          <BoardGuidance
            state={state}
            selectedColor={selectedMarbleColor}
            continuingCapture={captureSteps.path.length > 0}
            history={viewingHistory}
            waiting={isBotTurn ? (botPaused ? t.botPausedNote : t.botThinking) : undefined}
            onReturn={() => {
              if (historyEnd.id === currentNode.id) useCaptureStepView.getState().show(null, null);
              else navigateWhole(historyEnd, navigateToNode);
            }}
          />
        </>}
        actions={!isGameOver && <>
          {(botVsBot || botStuck) && botWatchControls}
          <ControlPanel onSurrender={() => setShowSurrenderConfirm(true)} hideResign={botVsBot} />
        </>}
      >
              <HexBoard
                fitContainer
                state={subStepBase ?? undefined}
                drawable
                lastMove={currentNode.move}
                fadeLastMoveTrace={currentNode.children.length === 0}
                onRingClick={subStepBase ? noop : handleRingClick}
                selectedRingId={subStep && subStepBase ? subStep.jumps[subStep.step - 1].to : captureSteps.position ?? selectedRingId}
                highlightedCaptures={subStepBase ? [] : availableCaptureChains.length ? captureSteps.nextJumps : highlightedCaptures}
                capturePath={subStep && subStepBase ? subStep.jumps.slice(0, subStep.step) : captureSteps.path}
                validRemovableRings={subStepBase ? [] : undefined}
              />
      </MatchLayout>

      {showRematchDialog && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-4 border-b dark:border-gray-700 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t.rematchChooseBoard}</h2>
              <button
                onClick={() => setShowRematchDialog(false)}
                aria-label={t.close}
                className="p-1 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-300 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-4 space-y-3">
              {([37, 48, 61] as const).map((boardSize) => (
                <button
                  key={boardSize}
                  onClick={() => {
                    // A rematch with a bot keeps the bots and swaps the colours —
                    // for two bots that is the other half of an arena pair.
                    if (bots.player1 || bots.player2) {
                      newBotGame({ boardSize, bots: { player1: bots.player2, player2: bots.player1 }, delayMs: botDelayMs });
                    } else {
                      newGame(boardSize);
                    }
                    setShowRematchDialog(false);
                  }}
                  className="w-full p-3 text-left bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors"
                >
                  {boardSize === 37 ? t.board37 : boardSize === 48 ? t.board48 : t.board61}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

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
                onClick={() => {
                  useGameStore.getState().surrender();
                  setShowSurrenderConfirm(false);
                }}
                className="flex-1 py-2 px-4 bg-red-500 hover:bg-red-600 text-white rounded-lg font-semibold transition-colors"
              >
                {t.confirmAction}
              </button>
            </div>
          </div>
        </div>
      )}

      {showRulesModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowRulesModal(false)}>
          <div
            className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b dark:border-gray-700 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t.rules}</h2>
              <button
                onClick={() => setShowRulesModal(false)}
                aria-label={t.close}
                className="p-1 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-300 transition-colors"
              >
                <X size={20} />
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
