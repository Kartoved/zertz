import { announceVictory } from '../utils/victory';
import { create } from 'zustand';
import { GameState, GameNode, MarbleColor, CaptureMove, Move, Player, PreMoveTree, PreMoveNotice } from '../game/types';
import {
  createInitialState,
  cloneState,
  hasAvailableCaptures,
  getCaptureChains,
  getWinType,
  skipRingRemoval,
  checkWinCondition,
} from '../game/GameEngine';
import { getValidRemovableRings } from '../game/Board';
import { applyPlacement, applyRingRemoval, applyCapture, normalizePhase } from '../utils/moveActions';
import * as roomsApi from '../db/roomsApi';
import { ChatMessage, FischerTimeControl, RatingDelta } from '../db/roomsApi';
import * as premovesApi from '../db/premovesApi';
import * as gamesStorage from '../db/gamesStorage';
import { playPlaceSound, playRemoveRingSound, playCaptureSound, playWinSound } from '../utils/sounds';
import { useAuthStore } from './authStore';
import { getI18nFromStorage } from '../i18n';
import { API_BASE, authHeaders, serializeTree, deserializeTree } from '../db/apiClient';
import {
  getDefaultPlayerNames,
  createRootNode,
  addMoveToTree,
  rebuildStateFromNode,
  rebuildStateFromNodeWithStart,
  findDeepestMainLine,
  findNodeAndParent,
  syncMainLineFlags,
  isDescendant,
  nodeDepth,
  mainLineNodeAtDepth,
} from '../utils/gameTreeUtils';
import {
  injectPremovesIntoTree,
  computeAnalysisRingSelection,
  applyAnalysisPlacement,
  applyAnalysisRingRemoval,
  applyAnalysisCapture,
  mergeLiveTreeIntoAnalysis,
} from './analysisActions';
import { analysisSubtreeToTree, SavePremoveResult } from './premovesActions';
import { serializeState, deserializeState } from '../db/apiClient';
import { loadAnalysis, saveAnalysis } from './analysisStorage';

interface RoomStore {
  // Guard: incremented while a move is being persisted to the server.
  // pollRoom checks this and skips the fetch while > 0.
  pendingMoveCount: number;

  // Correspondence-only "confirm before sending" gate. When a full turn is
  // completed in a correspondence game, the move is applied LOCALLY (board shows
  // it as a preview) but NOT sent to the server yet — instead `pendingMove` holds
  // the deferred submit closure and the UI shows an "Send move?" bar. Confirming
  // runs `submit`; cancelling reverts the local preview. `pendingMoveCount` is
  // held > 0 the whole time so polling can't clobber the preview.
  pendingMove: { submit: () => Promise<void>; revert: () => void; notation: string } | null;

  // Room info
  roomId: number | null;
  myPlayer: 1 | 2 | null;
  creatorPlayer: 1 | 2 | null;
  user1Id: number | null;
  user2Id: number | null;
  isLoading: boolean;
  error: string | null;
  lastUpdated: number;
  // The local winner may be an unconfirmed preview or a replayed position.
  confirmedWinner: number | null;
  winType: string | null;

  // Game state
  state: GameState;
  gameTree: GameNode;
  currentNode: GameNode;
  playerNames: { player1: string; player2: string };

  // UI state
  selectedMarbleColor: MarbleColor | null;
  selectedRingId: string | null;
  highlightedCaptures: CaptureMove[];
  availableCaptureChains: CaptureMove[][];

  // Rating
  rated: boolean;
  user1Rating: number | null;
  user2Rating: number | null;
  user1Country: string | null;
  user2Country: string | null;
  ratingDelta: RatingDelta | null;

  // Time control (online timed invite)
  timeControlBaseMs: number | null;
  timeControlIncrementMs: number | null;
  clockP1Ms: number | null;
  clockP2Ms: number | null;
  clockRunningSince: number | null;
  /** Opening-phase abort deadline (epoch ms) — set until both sides made their first move. */
  firstMoveDeadline: number | null;

  // Chat
  messages: ChatMessage[];
  lastMessageId: number;

  // Analysis mode (for correspondence games — explore positions and plan pre-moves)
  isAnalyzing: boolean;
  analysisState: GameState | null;
  analysisGameTree: GameNode | null;
  analysisCurrentNode: GameNode | null;
  analysisStartNodeId: string | null;
  // Bumped to Date.now() each time pollRoom merges new live moves into the
  // analysis tree. The UI watches this to surface a toast.
  lastLiveMergeAt: number;
  // The current player's conditional pre-move tree (correspondence only).
  premoves: PreMoveTree | null;
  // Latest server notice about my pre-move tree (fired / pruned) — drives a toast.
  premoveNotice: PreMoveNotice | null;
  // Custom starting position (imported ZIP). When set, board state for a node is
  // replayed from here instead of the standard board. null for ordinary games.
  roomSetup: GameState | null;
  // Arena tournament metadata (null for non-arena rooms). berserk = per-seat flags.
  tournamentId: number | null;
  berserk: { player1: boolean; player2: boolean } | null;

  // Actions
  createRoom: (
    boardSize: 37 | 48 | 61,
    creatorPlayer?: 1 | 2,
    rated?: boolean,
    timeControl?: FischerTimeControl | null,
    startState?: GameState | null,
    password?: string
  ) => Promise<number>;
  pendingPlayerChoice: 1 | 2 | null;
  requiresPassword: boolean;
  joinRoom: (roomId: number | string, options?: { watchOnly?: boolean }) => Promise<boolean>;
  claimSeat: (password?: string) => Promise<'ok' | 'invalidPassword' | 'seatUnavailable' | 'seatAttempts' | 'seatJoinFailed'>;
  declineSeat: () => void;
  pollRoom: () => Promise<void>;
  pollMessages: () => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  
  selectMarbleColor: (color: MarbleColor | null) => void;
  selectRing: (ringId: string | null) => void;
  handlePlacement: (ringId: string, opts?: { skipConfirm?: boolean }) => Promise<void>;
  handleRingRemoval: (ringId: string, opts?: { skipConfirm?: boolean }) => Promise<void>;
  handleCapture: (captures: CaptureMove[], opts?: { skipConfirm?: boolean }) => Promise<void>;
  confirmPendingMove: () => Promise<void>;
  cancelPendingMove: () => void;
  undoLastMove: (overrideCheck?: boolean) => Promise<void>;
  navigateToNode: (targetNode: GameNode) => void;
  setPlayerName: (player: 1 | 2, name: string) => Promise<void>;
  surrender: () => Promise<void>;
  cancelGame: () => Promise<void>;
  addTime: () => Promise<void>;

  // Analysis actions
  enterAnalysis: () => void;
  exitAnalysis: () => void;
  analysisSelectMarbleColor: (color: MarbleColor | null) => void;
  analysisSelectRing: (ringId: string | null) => void;
  analysisHandlePlacement: (ringId: string) => void;
  analysisHandleRingRemoval: (ringId: string) => void;
  analysisHandleCapture: (captures: CaptureMove[]) => void;
  analysisNavigateToNode: (targetNode: GameNode) => void;
  deleteAnalysisBranch: (nodeId: string) => void;

  // Pre-moves actions
  loadPremoves: () => Promise<void>;
  armAnalysisSubtree: (playOwnMove?: boolean) => Promise<SavePremoveResult & { droppedMyAlternatives?: boolean }>;
  clearPremoves: () => Promise<void>;

  reset: () => void;
}

// pendingMoveCount is now a store field — see RoomStore interface below.

// Correspondence games are flagged by increment_ms === -1 (per-turn clock). They
// get the "confirm before sending" gate to prevent accidental taps in async play.
// (BIGINT columns come back as strings from node-postgres, so coerce.)
function isCorrespondenceInc(incrementMs: number | null): boolean {
  return incrementMs != null && Number(incrementMs) === -1;
}

// Defers a completed correspondence turn: applies it locally (preview) and stashes
// the server-sync closure for confirm/cancel. The extra pendingMoveCount bump keeps
// it elevated after the calling handler's `finally` decrement, so pollRoom won't
// overwrite the preview until the player confirms or cancels.
function stashPendingMove(
  set: (partial: Partial<RoomStore> | ((s: RoomStore) => Partial<RoomStore>)) => void,
  submit: () => Promise<void>,
  revert: () => void,
  notation: string
): void {
  set(s => ({ pendingMoveCount: s.pendingMoveCount + 1, pendingMove: { submit, revert, notation } }));
}

// Rebuilds board state at a node, replaying from a custom start (imported ZIP)
// when the room has one, else from the standard board.
export function rebuildRoomState(node: GameNode, boardSize: 37 | 48 | 61, roomSetup: GameState | null): GameState {
  return roomSetup ? rebuildStateFromNodeWithStart(roomSetup, node) : rebuildStateFromNode(node, boardSize);
}

// Builds the local-only "undo my just-made turn" closure: splice the turn's start
// node out of its parent and rebuild the state from the parent. Used to revert a
// correspondence preview when the player cancels instead of sending.
function makeRevert(
  set: (partial: Partial<RoomStore> | ((s: RoomStore) => Partial<RoomStore>)) => void,
  parentNode: GameNode,
  startNode: GameNode,
  boardSize: 37 | 48 | 61,
  roomSetup: GameState | null
): () => void {
  return () => {
    const idx = parentNode.children.indexOf(startNode);
    if (idx >= 0) {
      parentNode.children.splice(idx, 1);
      syncMainLineFlags(parentNode);
    }
    const revState = rebuildRoomState(parentNode, boardSize, roomSetup);
    set({
      state: revState,
      currentNode: parentNode,
      selectedMarbleColor: null,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
      winType: null,
    });
  };
}

function syncWinnerFromRoom(state: GameState, winnerNum: number | null): GameState {
  if (winnerNum == null || winnerNum === 0) return state; // 0 = cancelled, keep state_json winner
  const winnerPlayer: Player = winnerNum === 1 ? 'player1' : 'player2';
  if (state.winner === winnerPlayer) return state;
  const patched = cloneState(state);
  patched.winner = winnerPlayer;
  patched.phase = 'gameOver';
  return patched;
}

// Defensive phase normalizer applied to every state that arrives from the server.
// Fixes two known cases where the server can send a stale phase:
//
//  1. phase='placement' but captures are mandatory (pre-move auto-execute bug):
//     promote to 'capture'.
//
//  2. phase='ringRemoval' but no rings are actually removable (can happen when
//     the board state makes every adjacent ring occupied/invalid at the moment
//     the premove was saved, or when the server auto-executes a premove step
//     whose preceding placeMarble call left no free rings):
//     execute the implicit skipRingRemoval (which also claims a group the
//     placement filled — the server's replay does the same).
//
// Clones only when a patch is needed; returns the original reference otherwise.
function normalizePhaseForCaptures(state: GameState): GameState {
  if (state.winner || state.phase === 'gameOver') return state;

  if (state.phase === 'ringRemoval') {
    const validRings = getValidRemovableRings(state.rings);
    if (validRings.length === 0) {
      const patched = cloneState(state);
      skipRingRemoval(patched);
      const winner = checkWinCondition(patched);
      if (winner) { patched.winner = winner; patched.phase = 'gameOver'; }
      return patched;
    }
    return state;
  }

  if (state.phase === 'placement' && hasAvailableCaptures(state)) {
    const patched = cloneState(state);
    patched.phase = 'capture';
    return patched;
  }

  return state;
}

async function persistOnlineGame(
  roomId: number | null,
  state: GameState,
  tree: GameNode,
  playerNames: { player1: string; player2: string },
  winType: string | null
): Promise<void> {
  if (!roomId) return;
  await gamesStorage.saveGame(String(roomId), state, tree, playerNames, winType, true);
}

// Persists the user's analysis tree + cursor to localStorage. No-op for
// anonymous users (analysis is gated on login in the UI), or when there's
// nothing to save. Called after every analysis mutation so that the user can
// close the tab and resume later within the TTL.
function persistAnalysisLocal(snapshot: {
  roomId: number | null;
  analysisGameTree: GameNode | null;
  analysisCurrentNode: GameNode | null;
  analysisStartNodeId: string | null;
}): void {
  const { roomId, analysisGameTree, analysisCurrentNode, analysisStartNodeId } = snapshot;
  const userId = useAuthStore.getState().user?.id;
  if (!userId || !roomId || !analysisGameTree || !analysisCurrentNode || !analysisStartNodeId) return;
  saveAnalysis(userId, roomId, {
    tree: analysisGameTree,
    currentNodeId: analysisCurrentNode.id,
    startNodeId: analysisStartNodeId,
  });
}

const _initialRoot = createRootNode();
// Keep both clicks responsive, but send the completed turn after its placement.
const placementWrites = new WeakMap<GameNode, Promise<unknown>>();
let joinGeneration = 0;

export const useRoomStore = create<RoomStore>((set, get) => ({
  ...(() => {
    const defaults = getDefaultPlayerNames();
    return { playerNames: defaults };
  })(),
  pendingMoveCount: 0,
  pendingMove: null,
  roomId: null,
  myPlayer: null,
  creatorPlayer: null,
  user1Id: null,
  user2Id: null,
  isLoading: false,
  error: null,
  lastUpdated: 0,
  confirmedWinner: null,
  winType: null,

  state: createInitialState(37),
  gameTree: _initialRoot,
  currentNode: _initialRoot,

  selectedMarbleColor: null,
  selectedRingId: null,
  highlightedCaptures: [],
  availableCaptureChains: [],

  rated: false,
  user1Rating: null,
  user2Rating: null,
  user1Country: null,
  user2Country: null,
  ratingDelta: null,
  timeControlBaseMs: null,
  timeControlIncrementMs: null,
  clockP1Ms: null,
  clockP2Ms: null,
  clockRunningSince: null,
  firstMoveDeadline: null,

  messages: [],
  lastMessageId: 0,
  pendingPlayerChoice: null,
  requiresPassword: false,

  isAnalyzing: false,
  analysisState: null,
  analysisGameTree: null,
  analysisCurrentNode: null,
  analysisStartNodeId: null,
  lastLiveMergeAt: 0,
  premoves: null,
  premoveNotice: null,
  roomSetup: null,
  tournamentId: null,
  berserk: null,

  createRoom: async (boardSize, creatorPlayer = 1, rated = true, timeControl = null, startState = null, password) => {
    set({ isLoading: true, error: null });
    try {
      // startState (imported ZIP) overrides the standard board; its size wins.
      const initialState = startState ?? createInitialState(boardSize);
      const size = initialState.boardSize;
      const setupJson = startState ? serializeState(startState) : null;
      const rootNode = createRootNode();

      const roomId = await roomsApi.createRoom(size, initialState, rootNode, creatorPlayer, rated, timeControl, setupJson, password);
      
      const authUser = useAuthStore.getState().user;
      const names = { ...getDefaultPlayerNames() };
      if (authUser) {
        if (creatorPlayer === 1) names.player1 = authUser.username;
        else names.player2 = authUser.username;
        await roomsApi.updatePlayerName(roomId, creatorPlayer, authUser.username);
      }

      set({
        roomId,
        myPlayer: creatorPlayer,
        requiresPassword: !!password,
        creatorPlayer,
        user1Id: creatorPlayer === 1 ? authUser?.id ?? null : null,
        user2Id: creatorPlayer === 2 ? authUser?.id ?? null : null,
        state: initialState,
        gameTree: rootNode,
        currentNode: rootNode,
        roomSetup: startState ?? null,
        playerNames: names,
        isLoading: false,
        lastUpdated: Date.now(),
        confirmedWinner: null,
        winType: null,
        timeControlBaseMs: timeControl?.baseMs ?? null,
        timeControlIncrementMs: timeControl?.incrementMs ?? null,
        clockP1Ms: timeControl?.baseMs ?? null,
        clockP2Ms: timeControl?.baseMs ?? null,
        clockRunningSince: null,
        firstMoveDeadline: null,
        messages: [],
        lastMessageId: 0,
      });

      return roomId;
    } catch (err) {
      set({ error: getI18nFromStorage().t.createRoomError, isLoading: false });
      throw err;
    }
  },

  joinRoom: async (roomId, options) => {
    const generation = ++joinGeneration;
    set({ isLoading: true, error: null });
    try {
      const room = await roomsApi.getRoom(roomId);
      if (generation !== joinGeneration) return false;
      if (!room) {
        set({ error: 'Room not found', isLoading: false });
        return false;
      }

      // Parse roomId as number if it's a string
      const numericRoomId = typeof roomId === 'string' ? parseInt(roomId, 10) : roomId;

      // Determine seat by authenticated room binding first.
      let myPlayer: 1 | 2 | null = null;
      let pendingPlayerChoice: 1 | 2 | null = null;

      const authUser = useAuthStore.getState().user;
      const names = { ...room.playerNames };
      // Suppress seat-claim prompts when:
      //  - the caller signalled watch-only intent (e.g. user came from a games list), or
      //  - the game is already over (no point sitting down at a finished match).
      const allowSeatPrompt = !options?.watchOnly && !room.winner;
      if (authUser) {
        if (room.user1Id === authUser.id) {
          myPlayer = 1;
        } else if (room.user2Id === authUser.id) {
          myPlayer = 2;
        } else if (allowSeatPrompt && room.user1Id == null) {
          // Free seat — let user choose instead of auto-claiming
          pendingPlayerChoice = 1;
        } else if (allowSeatPrompt && room.user2Id == null) {
          // Free seat — let user choose instead of auto-claiming
          pendingPlayerChoice = 2;
        }
      }

      if (authUser && myPlayer) {
        if (myPlayer === 1) names.player1 = authUser.username;
        else names.player2 = authUser.username;
        await roomsApi.updatePlayerName(numericRoomId, myPlayer, authUser.username);
        // Associate user_id with the room for rated games
        try {
          await fetch(`${API_BASE}/api/rooms/${numericRoomId}/join`, {
            method: 'PUT',
            headers: authHeaders(),
            body: JSON.stringify({ playerIndex: myPlayer }),
          });
        } catch { /* ignore join errors */ }
      }

      if (generation !== joinGeneration) return false;
      const syncedState = normalizePhaseForCaptures(syncWinnerFromRoom(room.state, room.winner));

      set({
        roomId: numericRoomId,
        myPlayer,
        pendingPlayerChoice,
        requiresPassword: room.requiresPassword,
        creatorPlayer: room.creatorPlayer,
        user1Id: myPlayer === 1 && authUser ? authUser.id : room.user1Id,
        user2Id: myPlayer === 2 && authUser ? authUser.id : room.user2Id,
        state: syncedState,
        gameTree: room.tree,
        currentNode: findDeepestMainLine(room.tree),
        roomSetup: room.setupJson ? deserializeState(room.setupJson) : null,
        playerNames: names,
        isLoading: false,
        lastUpdated: room.updatedAt,
        confirmedWinner: room.winner,
        winType: room.winType,
        rated: room.rated,
        user1Rating: room.user1Rating,
        user2Rating: room.user2Rating,
        user1Country: myPlayer === 1 && authUser ? authUser.country : room.user1Country,
        user2Country: myPlayer === 2 && authUser ? authUser.country : room.user2Country,
        ratingDelta: room.ratingDelta,
        timeControlBaseMs: room.timeControlBaseMs,
        timeControlIncrementMs: room.timeControlIncrementMs,
        clockP1Ms: room.clockP1Ms,
        clockP2Ms: room.clockP2Ms,
        clockRunningSince: room.clockRunningSince,
        firstMoveDeadline: room.firstMoveDeadline,
        tournamentId: room.tournamentId,
        berserk: room.berserk,
      });

      // Only the user's own games belong in local storage (the "Current" list);
      // spectated games must not pollute it.
      if (myPlayer) await persistOnlineGame(numericRoomId, syncedState, room.tree, names, room.winType);

      // Load chat messages
      const messages = await roomsApi.getChatMessages(roomId);
      set({
        messages,
        lastMessageId: messages.length > 0 ? messages[messages.length - 1].id : 0,
      });

      // Load this player's pre-moves (no-op if not in any seat)
      if (myPlayer) {
        try {
          const { trees, notice } = await premovesApi.getPremoves(numericRoomId);
          set({ premoves: myPlayer === 1 ? trees.player1 : trees.player2, premoveNotice: notice });
        } catch { /* ignore */ }
      }

      return true;
    } catch (err) {
      if (generation !== joinGeneration) return false;
      set({ error: 'Failed to join room', isLoading: false });
      return false;
    }
  },

  pollRoom: async () => {
    const { roomId, state: initialState, pendingMoveCount } = get();
    if (!roomId || pendingMoveCount > 0) return;

    // A whole turn can start and finish while either GET is in flight.
    // The counter alone is then zero again, but the position has changed.
    const stale = () => {
      const current = get();
      return current.roomId !== roomId || current.state !== initialState || current.pendingMoveCount > 0;
    };
    try {
      const head = await roomsApi.getRoomHead(roomId);
      if (!head || stale() || head.updatedAt <= get().lastUpdated) return;

      const room = await roomsApi.getRoom(roomId);
      if (!room || stale()) return;

      const { lastUpdated, myPlayer: myP } = get();
      if (room.updatedAt > lastUpdated) {
        const prevWinner = get().state.winner;
        const syncedState = normalizePhaseForCaptures(syncWinnerFromRoom(room.state, room.winner));
        if (get().confirmedWinner == null && myP && room.winner === myP && !get().isAnalyzing) {
          announceVictory();
        }
        if (syncedState.winner && !prevWinner && get().rated) {
          useAuthStore.getState().fetchMe();
        }
        // Refresh pre-moves: the tree might have just shifted down (a branch
        // auto-fired) or been pruned, and we need to mirror that.
        if (myP) {
          premovesApi.getPremoves(roomId).then(({ trees, notice }) => {
            set({ premoves: myP === 1 ? trees.player1 : trees.player2, premoveNotice: notice });
          }).catch(() => { /* ignore */ });
        }

        // If the user is currently analyzing, merge new live moves into the
        // analysis tree without moving their analysisCurrentNode pointer.
        const { isAnalyzing, analysisGameTree } = get();
        let mergedAnalysisTree: GameNode | null = null;
        if (isAnalyzing && analysisGameTree) {
          const added = mergeLiveTreeIntoAnalysis(analysisGameTree, room.tree);
          if (added > 0) {
            // Swap the root reference so subscribers re-render. Mutations are
            // already applied to the shared subtree.
            mergedAnalysisTree = { ...analysisGameTree };
          }
        }

        set({
          state: syncedState,
          gameTree: room.tree,
          currentNode: findDeepestMainLine(room.tree),
          playerNames: room.playerNames,
          user1Id: room.user1Id,
          user2Id: room.user2Id,
          lastUpdated: room.updatedAt,
          confirmedWinner: room.winner,
          winType: room.winType,
          selectedMarbleColor: null,
          selectedRingId: null,
          highlightedCaptures: [],
          availableCaptureChains: [],
          rated: room.rated,
          user1Rating: room.user1Rating,
          user2Rating: room.user2Rating,
          user1Country: room.user1Country,
          user2Country: room.user2Country,
          ratingDelta: room.ratingDelta || get().ratingDelta,
          timeControlBaseMs: room.timeControlBaseMs,
          timeControlIncrementMs: room.timeControlIncrementMs,
          clockP1Ms: room.clockP1Ms,
          clockP2Ms: room.clockP2Ms,
          clockRunningSince: room.clockRunningSince,
          firstMoveDeadline: room.firstMoveDeadline,
          tournamentId: room.tournamentId,
          berserk: room.berserk,
          ...(mergedAnalysisTree ? { analysisGameTree: mergedAnalysisTree, lastLiveMergeAt: Date.now() } : {}),
        });
        if (myP) await persistOnlineGame(roomId, syncedState, room.tree, room.playerNames, room.winType);
        if (mergedAnalysisTree) persistAnalysisLocal(get());
      }
    } catch {
      // Ignore polling errors
    }
  },

  pollMessages: async () => {
    const { roomId, lastMessageId, state } = get();
    if (!roomId || state.winner) return;

    try {
      const newMessages = await roomsApi.getChatMessages(roomId, lastMessageId);
      if (newMessages.length > 0) {
        set(s => {
          const existingIds = new Set(s.messages.map(m => m.id));
          const unique = newMessages.filter(m => !existingIds.has(m.id));
          if (unique.length === 0) return s;
          return {
            messages: [...s.messages, ...unique],
            lastMessageId: newMessages[newMessages.length - 1].id,
          };
        });
      }
    } catch {
      // Ignore polling errors
    }
  },

  sendMessage: async (text) => {
    const { roomId, myPlayer, state } = get();
    if (!roomId || !myPlayer || !text.trim()) return;

    try {
      const message = await roomsApi.sendChatMessage(roomId, myPlayer, text.trim(), state.moveNumber);
      // Add message optimistically but do NOT update lastMessageId.
      // This prevents skipping messages from the opponent that may have IDs
      // between the previous lastMessageId and the just-sent message's ID.
      // pollMessages will discover the sent message and advance lastMessageId correctly.
      set(s => {
        if (s.messages.some(m => m.id === message.id)) return s;
        return { messages: [...s.messages, message] };
      });
    } catch {
      // Ignore send errors
    }
  },

  selectMarbleColor: (color) => {
    const { myPlayer, state } = get();
    if (!myPlayer) return;
    const myPlayerStr = myPlayer === 1 ? 'player1' : 'player2';
    if (state.currentPlayer !== myPlayerStr) return; // Not my turn
    set({ selectedMarbleColor: color, selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [] });
  },

  selectRing: (ringId) => {
    const { state, myPlayer } = get();
    if (!myPlayer) return;
    const myPlayerStr = myPlayer === 1 ? 'player1' : 'player2';
    if (state.currentPlayer !== myPlayerStr) return; // Not my turn
    if (!ringId) {
      set({ selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [] });
      return;
    }

    const ring = state.rings.get(ringId);
    if (!ring || ring.isRemoved) return;

    if (state.phase === 'capture' && ring.marble) {
      const chains = getCaptureChains(state, ringId);
      if (chains.length > 0) {
        set({
          selectedRingId: ringId,
          highlightedCaptures: chains.map(c => c[c.length - 1]),
          availableCaptureChains: chains,
        });
      } else {
        // Marble has no captures from here — clear stale highlights.
        set({ selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [] });
      }
    } else if (state.phase === 'capture' && !ring.marble) {
      // Empty ring clicked during capture phase — clear selection.
      set({ selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [] });
    } else if (state.phase === 'placement' && !ring.marble) {
      set({ selectedRingId: ringId, highlightedCaptures: [] });
    }
  },

  handlePlacement: async (ringId, opts) => {
    const { state, selectedMarbleColor, roomId, currentNode, gameTree, playerNames, myPlayer, timeControlIncrementMs } = get();
    if (!selectedMarbleColor || !roomId || !myPlayer || state.winner || state.phase !== 'placement') return;
    // Turn enforcement
    const myPlayerStr = myPlayer === 1 ? 'player1' : 'player2';
    if (state.currentPlayer !== myPlayerStr) return;
    const confirmGate = !opts?.skipConfirm && isCorrespondenceInc(timeControlIncrementMs);

    set(s => ({ pendingMoveCount: s.pendingMoveCount + 1 }));
    try {
      const result = applyPlacement(state, ringId, selectedMarbleColor);
      if (!result) return;

      const { newState, move, winner, winType, needsRingRemoval } = result;
      normalizePhase(newState);

      playPlaceSound();
      if (winner) playWinSound();

      const newNode = addMoveToTree(currentNode, move, state.currentPlayer, state.moveNumber, state.boardSize);
      set({ state: newState, currentNode: newNode, selectedMarbleColor: null, selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [], winType: winType ?? null });

      if (!needsRingRemoval) {
        // Turn completes here — gate the send behind a confirmation in
        // correspondence games (otherwise submit immediately).
        const submit = async () => {
          const winnerNum = winner === 'player1' ? 1 : winner === 'player2' ? 2 : null;
          const currentPlayerNum = newState.currentPlayer === 'player1' ? 1 : 2;
          const res = await roomsApi.updateRoomState(roomId, newState, gameTree, currentPlayerNum as 1 | 2, winnerNum, winType, myPlayer || undefined);
          if (res.ratingDelta) set({ ratingDelta: res.ratingDelta });
          if (winner && get().rated) useAuthStore.getState().fetchMe();
          await persistOnlineGame(roomId, newState, gameTree, playerNames, winType);
        };
        if (confirmGate) {
          stashPendingMove(set, submit, makeRevert(set, currentNode, newNode, state.boardSize, get().roomSetup), newNode.notation);
          return;
        }
        await submit();
      } else {
        // Intermediate placement (ring removal still owed, turn stays mine). In
        // a confirm-gated game, hold it locally — nothing is sent until the whole
        // turn is completed and confirmed after the ring removal step.
        if (!confirmGate) {
          const currentPlayerNum = state.currentPlayer === 'player1' ? 1 : 2;
          const write = roomsApi.updateRoomState(roomId, newState, gameTree, currentPlayerNum as 1 | 2, null, null, myPlayer);
          placementWrites.set(newNode, write);
          try {
            await write;
          } finally {
            placementWrites.delete(newNode);
          }
          if (get().state !== newState) return;
        }
        await persistOnlineGame(roomId, newState, gameTree, playerNames, null);
      }
    } catch (err) {
      console.error('[roomStore.handlePlacement] ERROR:', err);
    } finally {
      set(s => ({ pendingMoveCount: s.pendingMoveCount - 1 }));
    }
  },

  handleRingRemoval: async (ringId, opts) => {
    const { state, roomId, currentNode, gameTree, playerNames, myPlayer, timeControlIncrementMs } = get();
    if (!roomId || !myPlayer) return;
    // Turn enforcement (ring removal is still current player's turn)
    const myPlayerStrRR = myPlayer === 1 ? 'player1' : 'player2';
    if (state.currentPlayer !== myPlayerStrRR || state.winner || state.phase !== 'ringRemoval') return;

    const validRings = getValidRemovableRings(state.rings);
    if (!validRings.includes(ringId)) return;
    const confirmGate = !opts?.skipConfirm && isCorrespondenceInc(timeControlIncrementMs);

    set(s => ({ pendingMoveCount: s.pendingMoveCount + 1 }));
    try {
      const result = applyRingRemoval(state, currentNode, ringId);
      if (!result) return;

      const { newState, winner, winType } = result;
      normalizePhase(newState);

      playRemoveRingSound();
      if (winner) playWinSound();

      set({ state: newState, selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [], winType: winType ?? null });

      // Ring removal completes the placement turn — gate the send in correspondence.
      const submit = async () => {
        // The final snapshot contains the entire turn, so it can also
        // recover from a failed intermediate write (logged by handlePlacement).
        const placement = placementWrites.get(currentNode);
        if (placement) await placement.catch(() => undefined);
        const winnerNum = winner === 'player1' ? 1 : winner === 'player2' ? 2 : null;
        const currentPlayerNum = newState.currentPlayer === 'player1' ? 1 : 2;
        const res = await roomsApi.updateRoomState(roomId, newState, gameTree, currentPlayerNum as 1 | 2, winnerNum, winType, myPlayer || undefined);
        if (res.ratingDelta) set({ ratingDelta: res.ratingDelta });
        if (winner && get().rated) useAuthStore.getState().fetchMe();
        await persistOnlineGame(roomId, newState, gameTree, playerNames, winType);
      };
      // currentNode is the placement node (turn start); its parent is the
      // pre-turn position. Reverting splices the whole placement+removal turn.
      if (confirmGate && currentNode.parent) {
        stashPendingMove(set, submit, makeRevert(set, currentNode.parent, currentNode, state.boardSize, get().roomSetup), currentNode.notation);
        return;
      }
      await submit();
    } catch (err) {
      console.error('[roomStore.handleRingRemoval] ERROR:', err);
    } finally {
      set(s => ({ pendingMoveCount: s.pendingMoveCount - 1 }));
    }
  },

  handleCapture: async (captures, opts) => {
    const { state, roomId, currentNode, gameTree, playerNames, myPlayer, timeControlIncrementMs } = get();
    if (!roomId || !myPlayer) return;
    // Turn enforcement
    const myPlayerStrC = myPlayer === 1 ? 'player1' : 'player2';
    if (state.currentPlayer !== myPlayerStrC) return;
    const confirmGate = !opts?.skipConfirm && isCorrespondenceInc(timeControlIncrementMs);

    set(s => ({ pendingMoveCount: s.pendingMoveCount + 1 }));
    try {
      const { newState, move, previousPlayer, previousMoveNumber, winner, winType } = applyCapture(state, captures);
      normalizePhase(newState);

      const newNode = addMoveToTree(currentNode, move, previousPlayer, previousMoveNumber, state.boardSize);

      playCaptureSound();
      if (winner) playWinSound();

      set({ state: newState, currentNode: newNode, selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [], winType: winType ?? null });

      // A capture chain completes the turn only when no further capture is
      // mandated (phase advanced away from 'capture'). Gate the send in
      // correspondence; otherwise (mid-chain continuation) submit as before.
      const submit = async () => {
        const winnerNum = winner === 'player1' ? 1 : winner === 'player2' ? 2 : null;
        const currentPlayerNum = newState.currentPlayer === 'player1' ? 1 : 2;
        const res = await roomsApi.updateRoomState(roomId, newState, gameTree, currentPlayerNum as 1 | 2, winnerNum, winType, myPlayer || undefined);
        if (res.ratingDelta) set({ ratingDelta: res.ratingDelta });
        if (winner && get().rated) useAuthStore.getState().fetchMe();
        await persistOnlineGame(roomId, newState, gameTree, playerNames, winType);
      };
      const turnCompleted = newState.currentPlayer !== state.currentPlayer || !!winner;
      if (confirmGate && turnCompleted) {
        stashPendingMove(set, submit, makeRevert(set, currentNode, newNode, state.boardSize, get().roomSetup), newNode.notation);
        return;
      }
      await submit();
    } catch (err) {
      console.error('[roomStore.handleCapture] ERROR:', err);
    } finally {
      set(s => ({ pendingMoveCount: s.pendingMoveCount - 1 }));
    }
  },

  confirmPendingMove: async () => {
    const pm = get().pendingMove;
    if (!pm) return;
    try {
      await pm.submit();
    } catch (err) {
      console.error('[roomStore.confirmPendingMove] ERROR:', err);
    } finally {
      // Release the hold placed by stashPendingMove (which kept pendingMoveCount
      // elevated so polling couldn't clobber the preview).
      set(s => ({ pendingMoveCount: Math.max(0, s.pendingMoveCount - 1), pendingMove: null }));
    }
  },

  cancelPendingMove: () => {
    const pm = get().pendingMove;
    if (!pm) return;
    // Local-only revert of my just-made (but unsent) turn — no server sync ran.
    pm.revert();
    set(s => ({ pendingMoveCount: Math.max(0, s.pendingMoveCount - 1), pendingMove: null }));
  },

  undoLastMove: async (overrideCheck = false) => {
    const { roomId, currentNode, state, gameTree, playerNames, myPlayer } = get();
    if (!roomId || !myPlayer || !currentNode.parent) return;
    const myPlayerStr = myPlayer === 1 ? 'player1' : 'player2';
    if (!overrideCheck && currentNode.player !== myPlayerStr) return;

    set(s => ({ pendingMoveCount: s.pendingMoveCount + 1 }));
    try {
      // Walk back to find the first node belonging to myPlayer in their current consecutive turn.
      // A turn may span multiple tree nodes (e.g. placement node + one or more capture nodes).
      let startOfTurn = currentNode;
      while (
        startOfTurn.parent &&
        startOfTurn.parent.move !== null &&
        startOfTurn.parent.player === myPlayerStr
      ) {
        startOfTurn = startOfTurn.parent;
      }

      const parentNode = startOfTurn.parent!;
      const idx = parentNode.children.indexOf(startOfTurn);
      if (idx >= 0) {
        parentNode.children.splice(idx, 1);
        syncMainLineFlags(parentNode);
      }

      const newState = rebuildRoomState(parentNode, state.boardSize, get().roomSetup);
      const winner = newState.winner;
      const winType = winner && winner !== 'cancelled' ? getWinType(newState, winner) : null;

      set({
        state: newState,
        currentNode: parentNode,
        selectedMarbleColor: null,
        selectedRingId: null,
        highlightedCaptures: [],
        availableCaptureChains: [],
        winType,
      });

      const winnerNum = winner === 'player1' ? 1 : winner === 'player2' ? 2 : null;
      const currentPlayerNum = newState.currentPlayer === 'player1' ? 1 : 2;
      // isUndo=true tells the backend to skip clock deduction — clocks must not change on undo
      await roomsApi.updateRoomState(roomId, newState, gameTree, currentPlayerNum as 1 | 2, winnerNum, winType, myPlayer, true);
      await persistOnlineGame(roomId, newState, gameTree, playerNames, winType);
    } catch (err) {
      console.error('[roomStore.undoLastMove] ERROR:', err);
    } finally {
      set(s => ({ pendingMoveCount: s.pendingMoveCount - 1 }));
    }
  },

  navigateToNode: (targetNode) => {
    const { state } = get();
    const newState = rebuildRoomState(targetNode, state.boardSize, get().roomSetup);

    set({
      state: newState,
      currentNode: targetNode,
      selectedMarbleColor: null,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });
  },

  setPlayerName: async (player, name) => {
    const { roomId, playerNames, state, gameTree } = get();
    if (!roomId) return;

    const newNames = { ...playerNames };
    if (player === 1) newNames.player1 = name;
    else newNames.player2 = name;

    set({ playerNames: newNames });
    await roomsApi.updatePlayerName(roomId, player, name);
    await persistOnlineGame(roomId, state, gameTree, newNames, null);
  },

  surrender: async () => {
    const { roomId, state, gameTree, myPlayer, playerNames } = get();
    if (!roomId || !myPlayer || state.winner) return;

    set(s => ({ pendingMoveCount: s.pendingMoveCount + 1 }));
    try {
      const newState = cloneState(state);
      const winnerPlayer = myPlayer === 1 ? 'player2' : 'player1';
      newState.winner = winnerPlayer;
      const winType = 'surrender';

      set({
        state: newState,
        winType,
      });

      const winnerNum = winnerPlayer === 'player1' ? 1 : 2;
      const currentPlayerNum = newState.currentPlayer === 'player1' ? 1 : 2;
      const result = await roomsApi.updateRoomState(roomId, newState, gameTree, currentPlayerNum as 1 | 2, winnerNum, winType, myPlayer);
      if (result.ratingDelta) set({ ratingDelta: result.ratingDelta });
      await persistOnlineGame(roomId, newState, gameTree, playerNames, winType);
    } catch (err) {
      console.error('[roomStore.surrender] ERROR:', err);
    } finally {
      set(s => ({ pendingMoveCount: s.pendingMoveCount - 1 }));
    }
  },

  cancelGame: async () => {
    const { roomId, state, gameTree, playerNames } = get();
    if (!roomId || state.winner || (state.moveNumber ?? 0) > 2) return;

    set(s => ({ pendingMoveCount: s.pendingMoveCount + 1 }));
    try {
      await roomsApi.cancelGame(roomId);
      const newState = cloneState(state);
      newState.winner = 'cancelled';
      const winType = 'cancelled';
      set({ state: newState, winType });
      await persistOnlineGame(roomId, newState, gameTree, playerNames, winType);
    } catch (err) {
      console.error('[roomStore.cancelGame] ERROR:', err);
    } finally {
      set(s => ({ pendingMoveCount: s.pendingMoveCount - 1 }));
    }
  },

  addTime: async () => {
    const { roomId, myPlayer, state, timeControlBaseMs } = get();
    // Only meaningful in an ongoing timed game where I'm a seated player.
    if (!roomId || !myPlayer || state.winner || timeControlBaseMs == null) return;

    try {
      const result = await roomsApi.addTime(roomId);
      // Server returns the authoritative post-add clock values; mirror them
      // optimistically so the opponent's clock jumps without waiting for poll.
      set({
        clockP1Ms: result.clockP1Ms,
        clockP2Ms: result.clockP2Ms,
      });
    } catch (err) {
      console.error('[roomStore.addTime] ERROR:', err);
    }
  },

  claimSeat: async (password) => {
    const { roomId, pendingPlayerChoice, playerNames } = get();
    const authUser = useAuthStore.getState().user;
    if (!roomId || !pendingPlayerChoice || !authUser) return 'seatJoinFailed';
    const generation = joinGeneration;

    const names = { ...playerNames };
    if (pendingPlayerChoice === 1) names.player1 = authUser.username;
    else names.player2 = authUser.username;

    try {
      const response = await fetch(`${API_BASE}/api/rooms/${roomId}/join`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ playerIndex: pendingPlayerChoice, password }),
      });
      if (response.status === 403) return 'invalidPassword';
      if (response.status === 409) return 'seatUnavailable';
      if (response.status === 429) return 'seatAttempts';
      if (!response.ok || generation !== joinGeneration) return 'seatJoinFailed';
    } catch {
      return 'seatJoinFailed';
    }

    set({
      requiresPassword: false,
      myPlayer: pendingPlayerChoice,
      pendingPlayerChoice: null,
      playerNames: names,
      user1Id: pendingPlayerChoice === 1 ? authUser.id : get().user1Id,
      user2Id: pendingPlayerChoice === 2 ? authUser.id : get().user2Id,
    });
    return 'ok';
  },

  declineSeat: () => {
    set({ pendingPlayerChoice: null });
  },

  // ==================== Analysis mode ====================

  enterAnalysis: () => {
    const { state, gameTree, currentNode, isAnalyzing, premoves, roomId } = get();
    if (isAnalyzing) return;

    const authUserId = useAuthStore.getState().user?.id;
    const saved = (authUserId && roomId) ? loadAnalysis(authUserId, roomId) : null;

    let analysisTree: GameNode;
    let startNode: GameNode;
    let analysisCurrent: GameNode;
    let analysisStateValue: GameState;

    if (saved) {
      // Resume from previously saved session.
      analysisTree = saved.tree;
      // Sync any live moves that landed since last save.
      mergeLiveTreeIntoAnalysis(analysisTree, gameTree);

      const startFound = findNodeAndParent(analysisTree, saved.startNodeId);
      startNode = startFound?.node ?? analysisTree;

      const currentFound = findNodeAndParent(analysisTree, saved.currentNodeId);
      analysisCurrent = currentFound?.node ?? startNode;

      // Pre-moves dedup by move equality, so re-injecting won't duplicate.
      injectPremovesIntoTree(startNode, premoves);

      // Replay state at the user's last-viewed position.
      analysisStateValue = rebuildRoomState(analysisCurrent, state.boardSize, get().roomSetup);
      normalizePhase(analysisStateValue);
    } else {
      // Fresh start — clone the live tree at the current position.
      analysisTree = deserializeTree(serializeTree(gameTree));
      const found = findNodeAndParent(analysisTree, currentNode.id);
      startNode = found ? found.node : analysisTree;
      analysisCurrent = startNode;
      injectPremovesIntoTree(startNode, premoves);
      analysisStateValue = cloneState(state);
    }

    set({
      isAnalyzing: true,
      analysisState: analysisStateValue,
      analysisGameTree: analysisTree,
      analysisCurrentNode: analysisCurrent,
      analysisStartNodeId: startNode.id,
      selectedMarbleColor: null,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });

    persistAnalysisLocal(get());
  },

  exitAnalysis: () => {
    set({
      isAnalyzing: false,
      analysisState: null,
      analysisGameTree: null,
      analysisCurrentNode: null,
      analysisStartNodeId: null,
      selectedMarbleColor: null,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });
  },

  analysisSelectMarbleColor: (color) => {
    set({ selectedMarbleColor: color, selectedRingId: null, highlightedCaptures: [], availableCaptureChains: [] });
  },

  analysisSelectRing: (ringId) => {
    const { analysisState } = get();
    if (!analysisState) return;
    const slice = computeAnalysisRingSelection(analysisState, ringId);
    if (slice) set(slice);
  },

  analysisHandlePlacement: (ringId) => {
    const { analysisState, analysisCurrentNode, analysisGameTree, selectedMarbleColor } = get();
    if (!analysisState || !analysisCurrentNode || !analysisGameTree || !selectedMarbleColor) return;

    const result = applyAnalysisPlacement(analysisState, analysisCurrentNode, ringId, selectedMarbleColor);
    if (!result) return;

    set({
      analysisState: result.analysisState,
      analysisCurrentNode: result.analysisCurrentNode,
      analysisGameTree: { ...analysisGameTree },
      selectedMarbleColor: null,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });
    persistAnalysisLocal(get());
  },

  analysisHandleRingRemoval: (ringId) => {
    const { analysisState, analysisCurrentNode, analysisGameTree } = get();
    if (!analysisState || !analysisCurrentNode || !analysisGameTree) return;

    const result = applyAnalysisRingRemoval(analysisState, analysisCurrentNode, ringId);
    if (!result) return;

    set({
      analysisState: result.analysisState,
      analysisGameTree: { ...analysisGameTree },
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });
    persistAnalysisLocal(get());
  },

  analysisHandleCapture: (captures) => {
    const { analysisState, analysisCurrentNode, analysisGameTree } = get();
    if (!analysisState || !analysisCurrentNode || !analysisGameTree) return;

    const result = applyAnalysisCapture(analysisState, analysisCurrentNode, captures);
    set({
      analysisState: result.analysisState,
      analysisCurrentNode: result.analysisCurrentNode,
      analysisGameTree: { ...analysisGameTree },
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });
    persistAnalysisLocal(get());
  },

  analysisNavigateToNode: (targetNode) => {
    const { analysisState } = get();
    if (!analysisState) return;
    const newState = rebuildRoomState(targetNode, analysisState.boardSize, get().roomSetup);
    // rebuildStateFromNode replays moves but doesn't recompute phase after
    // captures — without this the navigated position can sit in 'placement'
    // when a capture is actually mandatory, which breaks capture selection
    // (e.g. building a second opponent-capture branch after navigating back).
    normalizePhase(newState);
    set({
      analysisState: newState,
      analysisCurrentNode: targetNode,
      selectedMarbleColor: null,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });
    persistAnalysisLocal(get());
  },

  // Prunes a variation from the analysis tree. If the viewed node was inside the
  // removed subtree, the view rewinds to its parent.
  deleteAnalysisBranch: (nodeId) => {
    const { analysisGameTree, analysisCurrentNode, state } = get();
    if (!analysisGameTree) return;
    const found = findNodeAndParent(analysisGameTree, nodeId);
    if (!found || !found.parent) return;

    const { node, parent } = found;
    parent.children = parent.children.filter(c => c.id !== nodeId);
    syncMainLineFlags(parent);

    let newCurrent = analysisCurrentNode;
    if (analysisCurrentNode && isDescendant(node, analysisCurrentNode.id)) {
      newCurrent = parent;
    }
    const newState = newCurrent ? rebuildRoomState(newCurrent, state.boardSize, get().roomSetup) : null;
    if (newState) normalizePhase(newState);

    set({
      analysisGameTree: { ...analysisGameTree },
      analysisCurrentNode: newCurrent,
      analysisState: newState ?? get().analysisState,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
    });
    persistAnalysisLocal(get());
  },

  // ==================== Pre-moves ====================

  loadPremoves: async () => {
    const { roomId, myPlayer } = get();
    if (!roomId || !myPlayer) return;
    try {
      const { trees, notice } = await premovesApi.getPremoves(roomId);
      set({ premoves: myPlayer === 1 ? trees.player1 : trees.player2, premoveNotice: notice });
    } catch {
      // ignore
    }
  },

  // Snapshots the variations built in the analysis board into the pre-move tree
  // — the single "arm my plan" flow. The anchor is the live position:
  //  - opponent to move → arm all opponent branches + my replies directly.
  //  - my move to play (arm-from-own) → returns `ownMoveFirst` so the UI can
  //    confirm; call again with playOwnMove=true to play my main-line move live
  //    (reusing the interactive handlers) and arm the subtree that follows.
  // Replaces whatever was armed (WYSIWYG from analysis).
  armAnalysisSubtree: async (playOwnMove = false) => {
    const { roomId, myPlayer, analysisGameTree, currentNode, state } = get();
    if (!roomId || !myPlayer || !analysisGameTree) {
      return { ok: false as const, reason: 'empty' as const };
    }
    // The plan is always rooted at the LIVE position (the analysis node at the
    // live game's depth), so already-played moves are never re-armed.
    const anchor = mainLineNodeAtDepth(analysisGameTree, nodeDepth(currentNode));

    const owner: Player = myPlayer === 1 ? 'player1' : 'player2';
    const firstMoves = anchor.children.filter(c => c.move);
    const mainFirst = firstMoves[0];
    const ownFirst = !!mainFirst && mainFirst.player === owner;

    const persist = async (tree: PreMoveTree | null, droppedMyAlternatives: boolean) => {
      const prev = get().premoves;
      set({ premoves: tree });
      try {
        await premovesApi.setPremoves(roomId, tree);
        return { ok: true as const, droppedMyAlternatives };
      } catch {
        set({ premoves: prev });
        return { ok: false as const, reason: 'error' as const };
      }
    };

    // Arm-from-own: my move leads. Play it live, then arm its subtree.
    if (ownFirst && mainFirst.move) {
      if (!playOwnMove) {
        return { ok: false as const, reason: 'ownMoveFirst' as const, firstMoveNotation: mainFirst.notation };
      }
      if (state.currentPlayer !== owner || state.winner) return { ok: false as const, reason: 'error' as const };

      // Build the tree from the position AFTER my move, before mutating the game.
      const afterState = rebuildRoomState(mainFirst, state.boardSize, get().roomSetup);
      normalizePhase(afterState);
      const built = analysisSubtreeToTree(mainFirst, owner, state.boardSize, serializeState(afterState));
      if (built.hasIncompleteMove) return { ok: false as const, reason: 'incompleteMove' as const };

      // Play my move for real, reusing the interactive handlers.
      const move: Move = mainFirst.move;
      if (move.type === 'placement') {
        // Guard: a placement that needs a ring removal MUST carry it, or we'd
        // submit a half-move and hang the game. Reject before touching the board.
        const beforeState = rebuildRoomState(anchor, state.boardSize, get().roomSetup);
        normalizePhase(beforeState);
        const placed = applyPlacement(beforeState, move.data.ringId, move.data.marbleColor);
        if (!placed) return { ok: false as const, reason: 'error' as const };
        if (placed.needsRingRemoval && !move.data.removedRingId) {
          return { ok: false as const, reason: 'incompleteMove' as const };
        }
        set({ selectedMarbleColor: move.data.marbleColor });
        // Arming has its own confirmation and checks the turn passed synchronously,
        // so bypass the correspondence "send move?" gate here.
        await get().handlePlacement(move.data.ringId, { skipConfirm: true });
        if (move.data.removedRingId) await get().handleRingRemoval(move.data.removedRingId, { skipConfirm: true });
      } else if (move.type === 'capture') {
        const { chain, ...firstCapture } = move.data;
        await get().handleCapture([firstCapture as CaptureMove, ...((chain as CaptureMove[]) || [])], { skipConfirm: true });
      } else {
        return { ok: false as const, reason: 'error' as const };
      }
      // Succeeded iff the turn passed (or the game ended).
      if (get().state.currentPlayer === owner && !get().state.winner) {
        return { ok: false as const, reason: 'error' as const };
      }
      return persist(built.tree, built.droppedMyAlternatives);
    }

    // Opponent to move: arm the anchor's subtree directly.
    const anchorState = rebuildRoomState(anchor, state.boardSize, get().roomSetup);
    normalizePhase(anchorState);
    const { tree, droppedMyAlternatives, hasIncompleteMove } =
      analysisSubtreeToTree(anchor, owner, state.boardSize, serializeState(anchorState));
    if (hasIncompleteMove) return { ok: false as const, reason: 'incompleteMove' as const };
    if (!tree) return { ok: false as const, reason: 'empty' as const };
    return persist(tree, droppedMyAlternatives);
  },

  clearPremoves: async () => {
    const { roomId, premoves } = get();
    if (!roomId || !premoves) return;
    const prev = premoves;
    set({ premoves: null });
    try {
      await premovesApi.setPremoves(roomId, null);
    } catch {
      set({ premoves: prev });
    }
  },

  reset: () => {
    ++joinGeneration;
    const rootNode = createRootNode();
    set({
      pendingMoveCount: 0,
      pendingMove: null,
      roomId: null,
      myPlayer: null,
      creatorPlayer: null,
      user1Id: null,
      user2Id: null,
      isLoading: false,
      error: null,
      lastUpdated: 0,
      confirmedWinner: null,
      state: createInitialState(37),
      gameTree: rootNode,
      currentNode: rootNode,
      playerNames: getDefaultPlayerNames(),
      selectedMarbleColor: null,
      selectedRingId: null,
      highlightedCaptures: [],
      availableCaptureChains: [],
      winType: null,
      rated: false,
      user1Rating: null,
      user2Rating: null,
      user1Country: null,
      user2Country: null,
      ratingDelta: null,
      timeControlBaseMs: null,
      timeControlIncrementMs: null,
      clockP1Ms: null,
      clockP2Ms: null,
      clockRunningSince: null,
      firstMoveDeadline: null,
      messages: [],
      lastMessageId: 0,
      requiresPassword: false,
      pendingPlayerChoice: null,
      isAnalyzing: false,
      analysisState: null,
      analysisGameTree: null,
      analysisCurrentNode: null,
      analysisStartNodeId: null,
      lastLiveMergeAt: 0,
      premoves: null,
      premoveNotice: null,
      roomSetup: null,
    });
  },
}));
