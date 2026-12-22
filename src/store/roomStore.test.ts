import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
