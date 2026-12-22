import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { onVictory } from '../utils/victory';
import { getValidRemovableRings } from '../game/Board';
import * as api from '../db/roomsApi';
import { useRoomStore as store } from './roomStore';

vi.mock('../i18n', () => ({ getI18nFromStorage: () => ({ language: 'en' }) }));
vi.mock('./authStore', () => ({ useAuthStore: { getState: () => ({ user: { id: 2, username: 'Bravo' } }) } }));
vi.mock('../db/roomsApi', () => ({ updateRoomState: vi.fn(), getRoomHead: vi.fn(), getRoom: vi.fn() }));
vi.mock('../db/premovesApi', () => ({ getPremoves: async () => ({ trees: {} }) }));
vi.mock('../db/gamesStorage', () => ({ saveGame: vi.fn() }));
vi.mock('../utils/sounds', () => ({ playPlaceSound: vi.fn(), playRemoveRingSound: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  store.getState().reset();
  store.setState({ roomId: 1, myPlayer: 1, selectedMarbleColor: 'white' });
  vi.mocked(api.updateRoomState).mockResolvedValue({ ratingDelta: null });
});

function place() {
  const { state, handlePlacement } = store.getState();
  return handlePlacement(Array.from(state.rings.keys())[0]);
}

function remove() {
  const { state, handleRingRemoval } = store.getState();
  return handleRingRemoval(getValidRemovableRings(state.rings)[0]);
}

it('keeps the opponent on turn when the opening placement request is slow', async () => {
  let finish!: () => void;
  vi.mocked(api.updateRoomState).mockImplementationOnce(() =>
    new Promise(resolve => { finish = () => resolve({ ratingDelta: null }); }));
  const placement = place();
  const removal = remove();
  expect(store.getState().state.currentPlayer).toBe('player2');
  expect(api.updateRoomState).toHaveBeenCalledTimes(1);
  finish();
  await Promise.all([placement, removal]);
  expect(vi.mocked(api.updateRoomState).mock.calls.map(args => args[3])).toEqual([1, 2]);
});

it('ignores an opening position fetched before a completed turn', async () => {
  const { state, gameTree, pollRoom } = store.getState();
  vi.mocked(api.getRoomHead).mockResolvedValue({ updatedAt: 10, winner: null });
  let finish!: () => void;
  vi.mocked(api.getRoom).mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ state, tree: gameTree, updatedAt: 10, winner: null } as Awaited<ReturnType<typeof api.getRoom>>);
  }));
  const poll = pollRoom();
  await Promise.resolve();
  await place();
  await remove();
  finish();
  await poll;
  expect(store.getState().state.currentPlayer).toBe('player2');
  expect(store.getState().state.moveNumber).toBe(2);
});

afterEach(() => { vi.unstubAllGlobals(); });

it('keeps the visitor spectating until the server accepts the password', async () => {
  store.setState({ myPlayer: null, pendingPlayerChoice: 2, requiresPassword: true });
  vi.stubGlobal('localStorage', { getItem: () => 'test-token' });
  const request = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 403 })
    .mockResolvedValueOnce({ ok: true, status: 200 });
  vi.stubGlobal('fetch', request);
  const { claimSeat, playerNames } = store.getState();

  expect(await claimSeat('wrong')).toBe('invalidPassword');
  expect(store.getState()).toMatchObject({ myPlayer: null, pendingPlayerChoice: 2, playerNames });
  expect(await claimSeat('correct')).toBe('ok');
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ playerIndex: 2, password: 'correct' });
  expect(store.getState()).toMatchObject({
    myPlayer: 2, pendingPlayerChoice: null, requiresPassword: false, playerNames: { player2: 'Bravo' },
  });
});

it.each([
  { seat: 1, winner: 1, analysis: false, expected: 1 },
  { seat: 2, winner: 1, analysis: false, expected: 0 },
  { seat: null, winner: 1, analysis: false, expected: 0 },
  { seat: 1, winner: 1, analysis: true, expected: 0 },
  { seat: 1, winner: 0, analysis: false, expected: 0 },
] as const)('celebrates a remote victory once for the winning player only %o', async ({ seat, winner, analysis, expected }) => {
  const celebrate = vi.fn();
  const unsubscribe = onVictory(celebrate);
  try {
    store.setState({ myPlayer: seat, isAnalyzing: analysis });
    const { pollRoom, state, gameTree, playerNames } = store.getState();
    for (const updatedAt of [10, 20]) {
      vi.mocked(api.getRoomHead).mockResolvedValue({ updatedAt, winner });
      vi.mocked(api.getRoom).mockResolvedValue({
        state, tree: gameTree, updatedAt, winner, playerNames,
      } as Awaited<ReturnType<typeof api.getRoom>>);
      await pollRoom();
      expect(store.getState().lastUpdated).toBe(updatedAt);
    }
    expect(celebrate).toHaveBeenCalledTimes(expected);
  } finally {
    unsubscribe();
  }
});

it('waits for the server result even when the local board already shows a win', async () => {
  const celebrate = vi.fn();
  const unsubscribe = onVictory(celebrate);
  try {
    const { pollRoom, state, gameTree, playerNames } = store.getState();
    store.setState({ state: { ...state, winner: 'player1', phase: 'gameOver' } });
    expect(celebrate).not.toHaveBeenCalled();
    vi.mocked(api.getRoomHead).mockResolvedValue({ updatedAt: 10, winner: 1 });
    vi.mocked(api.getRoom).mockResolvedValue({
      state, tree: gameTree, updatedAt: 10, winner: 1, playerNames,
    } as Awaited<ReturnType<typeof api.getRoom>>);
    await pollRoom();
    expect(celebrate).toHaveBeenCalledTimes(1);
  } finally {
    unsubscribe();
  }
});
