import { FastState, NO_WINNER } from './state';
import { ALL_COLORS, WIN_AT } from './rules';

export const WIN_SCORE = 1_000_000;

const PIECE_VALUE = [25, 20, 17];

function progressScore(captures: Uint8Array, side: number): number {
  let score = 0;
  let mixed = ALL_COLORS;
  for (let color = 0; color < 3; color++) {
    const n = captures[side * 3 + color];
    const share = n / WIN_AT[color];
    score += PIECE_VALUE[color] * n + Math.round(70 * share * share);
    if (n === WIN_AT[color] - 1) score += 100;
    mixed = Math.min(mixed, n);
  }
  score += mixed * 35 + Math.round(30 * (mixed / ALL_COLORS) ** 2);
  if (mixed === ALL_COLORS - 1) score += 100;
  return score;
}

export function evaluateFast(s: FastState, botSide: 0 | 1): number {
  if (s.winner !== NO_WINNER) return s.winner === botSide ? WIN_SCORE : -WIN_SCORE;
  const opponent = botSide === 0 ? 1 : 0;
  return progressScore(s.captures, botSide) - progressScore(s.captures, opponent);
}
