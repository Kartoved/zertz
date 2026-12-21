import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../game/GameEngine';
import { GameState, MarbleColor } from '../../game/types';
import { applyBotMoveDetailed, generateAllMoves, moveKey } from '../apply';
import { fastBot } from '../bots';
import { BOOKS } from '../positions/books';
import { openingState } from '../arena';

function boardOf(keep: Record<string, MarbleColor | null>): GameState {
  const state = createInitialState(37);
  for (const [id, ring] of state.rings) {
    if (id in keep) ring.marble = keep[id] ? { color: keep[id]! } : null;
    else ring.isRemoved = true;
  }
  return state;
}

function pick(state: GameState) {
  return fastBot('strong', 'test', { maxDepth: 1, budgetMs: 1000 }).pickMove(state, state.currentPlayer, () => 0.5);
}

describe('fast search bot', () => {
  it('plays a compulsory capture and takes an immediately winning marble', () => {
    const state = boardOf({ '0,3': 'white', '1,3': 'white', '2,3': null, '3,3': null });
    state.captures.player1.white = 3;
    const move = pick(state);
    expect(move).toEqual({
      type: 'capture',
      chain: [expect.objectContaining({ from: '0,3', captured: '1,3', to: '2,3' })],
    });
    expect(applyBotMoveDetailed(state, move!).state.winner).toBe('player1');
  });

  it('finds a placement that fills and claims a cut-off group', () => {
    const state = boardOf({
      '0,0': 'white',
      '1,0': null,
      '0,3': null,
      '1,3': 'black',
      '1,2': 'black',
      '0,2': 'gray',
      '-1,3': 'gray',
      '-1,4': 'black',
      '0,4': 'black',
    });
    const move = pick(state);
    expect(move).not.toBeNull();
    expect(applyBotMoveDetailed(state, move!).isolated.length).toBeGreaterThan(0);
  });

  it('returns legal moves from book positions on every board', () => {
    for (const size of [37, 48, 61] as const) {
      const state = openingState(size, BOOKS[size]![0]!);
      const move = pick(state);
      expect(move).not.toBeNull();
      const legal = new Set(generateAllMoves(state).map(moveKey));
      expect(legal.has(moveKey(move!))).toBe(true);
    }
  });
});
