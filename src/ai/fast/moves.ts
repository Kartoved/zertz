import { EMPTY, MAX_CELLS, REMOVED, isMarble } from './board';
import { FastState } from './state';
import {
  CaptureSeq,
  applyCapture,
  applyPlacement,
  captureSequences,
  hasCaptures,
  isRemovable,
  placeableColors,
} from './rules';

export const KIND_CAPTURE = 0;
export const KIND_PLACEMENT = 1;

export const packCapture = (index: number) => KIND_CAPTURE | (index << 2);
export const packPlacement = (cell: number, color: number, removed: number) =>
  KIND_PLACEMENT | (cell << 2) | (color << 8) | ((removed + 1) << 14);

export const kindOf = (move: number) => move & 3;
export const captureIndexOf = (move: number) => move >>> 2;
export const fieldA = (move: number) => (move >> 2) & 63;
export const fieldB = (move: number) => (move >> 8) & 63;
export const removedOf = (move: number) => ((move >> 14) & 127) - 1;

export interface Widths {
  moves: number;
  removals: number;
  forcing: number;
  isolation: number;
}

export const NARROW: Widths = { moves: 16, removals: 4, forcing: 12, isolation: 10 };
export const WIDE: Widths = { moves: 28, removals: 6, forcing: 20, isolation: 18 };

export interface MoveList {
  moves: number[];
  captures: CaptureSeq[];
}

export function applyMove(s: FastState, move: number, captures: CaptureSeq[]): void {
  if (kindOf(move) === KIND_CAPTURE) applyCapture(s, captures[captureIndexOf(move)]);
  else applyPlacement(s, fieldA(move), fieldB(move), removedOf(move));
}

const cellScore = new Int32Array(MAX_CELLS);
const removalScore = new Int32Array(MAX_CELLS);
const safety = new Int16Array(MAX_CELLS * (MAX_CELLS + 1));
const seen = new Uint8Array(MAX_CELLS);
const queue = new Int32Array(MAX_CELLS);
const conditionalGain = new Int32Array(MAX_CELLS);

function scoreCells(s: FastState): void {
  const { n, neighbors, centre } = s.geo;
  for (let cell = 0; cell < n; cell++) {
    let adjacent = 0;
    for (let dir = 0; dir < 6; dir++) {
      const next = neighbors[cell * 6 + dir];
      if (next >= 0 && isMarble(s.cells[next])) adjacent++;
    }
    cellScore[cell] = Math.max(0, 6 - centre[cell]) * 2 + adjacent * 5;
    removalScore[cell] = adjacent * 4 + centre[cell];
  }
}

function leavesCapture(s: FastState, cell: number, removed: number): boolean {
  const stride = s.geo.n + 1;
  const key = cell * stride + removed + 1;
  const cached = safety[key];
  if (cached >= 0) return cached === 1;
  s.cells[cell] = 1;
  if (removed >= 0) s.cells[removed] = REMOVED;
  const result = hasCaptures(s);
  s.cells[cell] = EMPTY;
  if (removed >= 0) s.cells[removed] = EMPTY;
  safety[key] = result ? 1 : 0;
  return result;
}

function captureValue(seq: CaptureSeq): number {
  return seq.length * 25;
}

interface IsolationPlan {
  cell: number;
  removed: number;
  gain: number;
}

/**
 * Finds placements that fill the last vacancy of a component and cuts that
 * leave a full component behind. The whole board is scanned once per possible
 * cut rather than once per placement/cut pair.
 */
function isolationPlans(s: FastState, removable: number[], preferredCells: number[], limit: number): IsolationPlan[] {
  const plans: IsolationPlan[] = [];
  const cuts = removable.length > 0 ? removable : [-1];
  const { n, neighbors } = s.geo;

  for (const cut of cuts) {
    seen.fill(0, 0, n);
    conditionalGain.fill(0, 0, n);
    let automaticGain = 0;
    let conditionalCount = 0;
    const conditionalCells: number[] = [];

    for (let start = 0; start < n; start++) {
      if (start === cut || seen[start] || s.cells[start] === REMOVED) continue;
      let head = 0;
      let tail = 0;
      let empty = 0;
      let marbles = 0;
      let lastEmpty = -1;
      queue[tail++] = start;
      seen[start] = 1;
      while (head < tail) {
        const cell = queue[head++];
        if (s.cells[cell] === EMPTY) {
          empty++;
          lastEmpty = cell;
        } else if (isMarble(s.cells[cell])) marbles++;
        for (let dir = 0; dir < 6; dir++) {
          const next = neighbors[cell * 6 + dir];
          if (next < 0 || next === cut || seen[next] || s.cells[next] === REMOVED) continue;
          seen[next] = 1;
          queue[tail++] = next;
        }
      }
      if (marbles === 0 || empty > 1) continue;
      if (empty === 0) automaticGain += marbles;
      else {
        if (conditionalGain[lastEmpty] === 0) conditionalCells[conditionalCount++] = lastEmpty;
        conditionalGain[lastEmpty] += marbles;
      }
    }

    for (let i = 0; i < conditionalCount; i++) {
      const cell = conditionalCells[i];
      if (cell !== cut) plans.push({ cell, removed: cut, gain: automaticGain + conditionalGain[cell] });
    }
    if (automaticGain > 0) {
      for (const cell of preferredCells) {
        if (cell !== cut && s.cells[cell] === EMPTY) plans.push({ cell, removed: cut, gain: automaticGain });
      }
    }
  }

  plans.sort((a, b) => b.gain - a.gain || cellScore[b.cell] - cellScore[a.cell] || a.cell - b.cell || a.removed - b.removed);
  return plans.slice(0, limit);
}

/** Ranked quiet candidates plus explicit forcing and isolation turns. */
export function candidateMoves(s: FastState, widths: Widths = NARROW): MoveList {
  if (hasCaptures(s)) {
    const captures = captureSequences(s);
    const moves = captures.map((_, index) => packCapture(index));
    moves.sort((a, b) => captureValue(captures[captureIndexOf(b)]) - captureValue(captures[captureIndexOf(a)]));
    return { moves, captures };
  }

  const colors = placeableColors(s);
  if (colors.length === 0) return { moves: [], captures: [] };
  scoreCells(s);
  safety.fill(-1, 0, s.geo.n * (s.geo.n + 1));

  const empty: number[] = [];
  const removable: number[] = [];
  for (let cell = 0; cell < s.geo.n; cell++) {
    if (s.cells[cell] === EMPTY) empty.push(cell);
    if (isRemovable(s, cell)) removable.push(cell);
  }
  const rankedCells = empty.slice().sort((a, b) => cellScore[b] - cellScore[a] || a - b);
  const rankedRemovals = removable.slice().sort((a, b) => removalScore[b] - removalScore[a] || a - b);
  const topCells = rankedCells.slice(0, widths.moves);
  const generated: number[] = [];

  for (const cell of topCells) {
    const available = removable.length - (isRemovable(s, cell) ? 1 : 0);
    const removals: number[] = [];
    if (available > 0) {
      for (const removed of rankedRemovals) {
        if (removed === cell) continue;
        removals.push(removed);
        if (removals.length >= Math.min(widths.removals, available)) break;
      }
    } else removals.push(-1);

    for (const color of colors) {
      for (const removed of removals) generated.push(packPlacement(cell, color, removed));
    }
  }

  const rank = (move: number) => {
    const cell = fieldA(move);
    const removed = removedOf(move);
    const safe = leavesCapture(s, cell, removed) ? 0 : 120;
    return safe + cellScore[cell] * 4 + (removed >= 0 ? removalScore[removed] : 0) + (2 - fieldB(move));
  };
  generated.sort((a, b) => rank(b) - rank(a));
  const moves = generated.slice(0, widths.moves * widths.removals);
  const present = new Set(moves);
  const push = (move: number) => {
    if (present.has(move)) return;
    present.add(move);
    moves.push(move);
  };

  // A placement that hands over a compulsory capture is a forcing move, not
  // merely a bad static move. Keep these even when the safe ranking trims them.
  let forcingAdded = 0;
  for (const cell of rankedCells) {
    if (forcingAdded >= widths.forcing) break;
    if (!leavesCapture(s, cell, -1)) continue;
    let addedForCell = false;
    for (const removed of rankedRemovals) {
      if (removed === cell || !leavesCapture(s, cell, removed)) continue;
      for (const color of colors) push(packPlacement(cell, color, removed));
      addedForCell = true;
      break;
    }
    if (addedForCell) forcingAdded++;
  }

  const plans = isolationPlans(s, removable, rankedCells.slice(0, 4), widths.isolation);
  for (let i = plans.length - 1; i >= 0; i--) {
    const plan = plans[i];
    for (let c = colors.length - 1; c >= 0; c--) {
      const move = packPlacement(plan.cell, colors[c], plan.removed);
      if (present.has(move)) continue;
      present.add(move);
      moves.unshift(move);
    }
  }

  return { moves, captures: [] };
}
