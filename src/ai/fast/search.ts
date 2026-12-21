import { MAX_CELLS } from './board';
import { FastState, NO_WINNER, cloneFast } from './state';
import { hasCaptures } from './rules';
import { WIN_SCORE, evaluateFast } from './eval';
import {
  KIND_CAPTURE,
  MoveList,
  NARROW,
  WIDE,
  Widths,
  applyMove,
  candidateMoves,
  kindOf,
} from './moves';

export const BUDGET_MS = { easy: 100, medium: 700, strong: 1200, hard: 2500 } as const;
export type FastLevel = keyof typeof BUDGET_MS;

const MAX_DEPTH = 12;
const MAX_EXTENSION = 12;
const EXACT = 0;
const UPPER = 1;
const LOWER = 2;

class TimeUp {}

function splitmix32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
    return (z ^ (z >>> 15)) >>> 0;
  };
}

const CELL_STATES = 5;
const COUNT_SLOTS = 9;
const MAX_COUNT = 25;
const random = splitmix32(0x5e47a11);
const cellHi = new Int32Array(MAX_CELLS * CELL_STATES);
const cellLo = new Int32Array(MAX_CELLS * CELL_STATES);
const countHi = new Int32Array(COUNT_SLOTS * MAX_COUNT);
const countLo = new Int32Array(COUNT_SLOTS * MAX_COUNT);
for (let i = 0; i < cellHi.length; i++) { cellHi[i] = random(); cellLo[i] = random(); }
for (let i = 0; i < countHi.length; i++) { countHi[i] = random(); countLo[i] = random(); }
const sideHi = random();
const sideLo = random();

interface HashKey { hi: number; lo: number }

function hash(s: FastState): HashKey {
  let hi = 0;
  let lo = 0;
  for (let cell = 0; cell < s.geo.n; cell++) {
    const value = s.cells[cell];
    if (value === 0) continue;
    const key = cell * CELL_STATES + value;
    hi ^= cellHi[key];
    lo ^= cellLo[key];
  }
  for (let color = 0; color < 3; color++) {
    const pool = Math.min(s.pool[color], MAX_COUNT - 1);
    if (pool > 0) {
      const key = color * MAX_COUNT + pool;
      hi ^= countHi[key];
      lo ^= countLo[key];
    }
  }
  for (let slot = 0; slot < 6; slot++) {
    const taken = Math.min(s.captures[slot], MAX_COUNT - 1);
    if (taken > 0) {
      const key = (slot + 3) * MAX_COUNT + taken;
      hi ^= countHi[key];
      lo ^= countLo[key];
    }
  }
  if (s.side === 1) { hi ^= sideHi; lo ^= sideLo; }
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

class TranspositionTable {
  private readonly mask: number;
  private readonly hi: Int32Array;
  private readonly lo: Int32Array;
  private readonly depth: Int16Array;
  private readonly score: Float64Array;
  private readonly bound: Uint8Array;
  private readonly best: Int32Array;

  constructor(bits: number) {
    const size = 1 << bits;
    this.mask = size - 1;
    this.hi = new Int32Array(size).fill(-1);
    this.lo = new Int32Array(size);
    this.depth = new Int16Array(size).fill(-1);
    this.score = new Float64Array(size);
    this.bound = new Uint8Array(size);
    this.best = new Int32Array(size).fill(-1);
  }

  index(key: HashKey): number {
    return (key.hi ^ key.lo) & this.mask;
  }

  matches(index: number, key: HashKey): boolean {
    return this.hi[index] === (key.hi | 0) && this.lo[index] === (key.lo | 0);
  }

  usable(index: number, depth: number, alpha: number, beta: number): boolean {
    if (this.depth[index] < depth) return false;
    if (this.bound[index] === EXACT) return true;
    return this.bound[index] === LOWER ? this.score[index] >= beta : this.score[index] <= alpha;
  }

  put(index: number, key: HashKey, depth: number, score: number, bound: number, best: number): void {
    this.hi[index] = key.hi | 0;
    this.lo[index] = key.lo | 0;
    this.depth[index] = depth;
    this.score[index] = score;
    this.bound[index] = bound;
    this.best[index] = best;
  }

  storedScore(index: number): number { return this.score[index]; }
  storedBest(index: number): number { return this.best[index]; }
}

export interface FastSearchOptions {
  budgetMs?: number;
  maxDepth?: number;
  widths?: Partial<Widths>;
  rootMoves?: number;
  rootRemovals?: number;
  forcing?: number;
  isolation?: number;
  tableBits?: number;
  pvs?: boolean | number;
  killers?: boolean | number;
  history?: boolean | number;
}

interface Context {
  botSide: 0 | 1;
  deadline: number;
  nodes: number;
  table: TranspositionTable;
  widths: Widths;
  pvs: boolean;
  useKillers: boolean;
  useHistory: boolean;
  killers: Int32Array;
  history: Int32Array;
}

const historyKey = (side: number, move: number) => (side << 14) | (move & ((1 << 14) - 1));

function recordCutoff(ctx: Context, s: FastState, ply: number, move: number, depth: number): void {
  if (ctx.useKillers && ctx.killers[ply * 2] !== move) {
    ctx.killers[ply * 2 + 1] = ctx.killers[ply * 2];
    ctx.killers[ply * 2] = move;
  }
  if (ctx.useHistory) ctx.history[historyKey(s.side, move)] += depth * depth;
}

function orderMoves(ctx: Context, s: FastState, ply: number, moves: number[], hint: number): void {
  const quiet = kindOf(moves[0]) !== KIND_CAPTURE;
  if (ctx.useHistory && quiet) {
    const side = s.side;
    const ranked = moves.map((move, index) => ({ move, index, score: ctx.history[historyKey(side, move)] }));
    ranked.sort((a, b) => b.score - a.score || a.index - b.index);
    for (let i = 0; i < moves.length; i++) moves[i] = ranked[i].move;
  }
  if (ctx.useKillers && quiet) {
    for (let k = 1; k >= 0; k--) {
      const killer = ctx.killers[ply * 2 + k];
      if (killer < 0) continue;
      const index = moves.indexOf(killer);
      if (index > 0) { moves.splice(index, 1); moves.unshift(killer); }
    }
  }
  if (hint >= 0) {
    const index = moves.indexOf(hint);
    if (index > 0) { moves.splice(index, 1); moves.unshift(hint); }
  }
}

function search(
  s: FastState,
  depth: number,
  extensions: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: Context,
): number {
  if ((ctx.nodes++ & 63) === 0 && Date.now() > ctx.deadline) throw new TimeUp();
  if (s.winner !== NO_WINNER) return evaluateFast(s, ctx.botSide);

  const forcing = hasCaptures(s);
  if (depth <= 0 && (!forcing || extensions >= MAX_EXTENSION)) return evaluateFast(s, ctx.botSide);
  const nextDepth = forcing ? depth : depth - 1;
  const nextExtensions = forcing ? extensions + 1 : extensions;

  const key = hash(s);
  const tableIndex = ctx.table.index(key);
  const found = ctx.table.matches(tableIndex, key);
  if (found && ctx.table.usable(tableIndex, nextDepth, alpha, beta)) return ctx.table.storedScore(tableIndex);

  const list: MoveList = candidateMoves(s, ctx.widths);
  if (list.moves.length === 0) return 0;
  orderMoves(ctx, s, ply, list.moves, found ? ctx.table.storedBest(tableIndex) : -1);

  const maximizing = s.side === ctx.botSide;
  const alphaIn = alpha;
  const betaIn = beta;
  let best = maximizing ? -Infinity : Infinity;
  let bestMove = -1;

  for (let i = 0; i < list.moves.length; i++) {
    const move = list.moves[i];
    const child = cloneFast(s);
    applyMove(child, move, list.captures);
    let score: number;

    if (i === 0 || !ctx.pvs) {
      score = search(child, nextDepth, nextExtensions, alpha, beta, ply + 1, ctx);
    } else {
      const nullAlpha = maximizing ? alpha : beta - 1;
      const nullBeta = maximizing ? alpha + 1 : beta;
      score = search(child, nextDepth, nextExtensions, nullAlpha, nullBeta, ply + 1, ctx);
      const improves = maximizing ? score > alpha : score < beta;
      if (improves && score > alpha && score < beta) {
        score = search(child, nextDepth, nextExtensions, alpha, beta, ply + 1, ctx);
      }
    }

    if (maximizing) {
      if (score > best) { best = score; bestMove = move; }
      if (best > alpha) alpha = best;
    } else {
      if (score < best) { best = score; bestMove = move; }
      if (best < beta) beta = best;
    }
    if (beta <= alpha) {
      if (!forcing) recordCutoff(ctx, s, ply, move, nextDepth + 1);
      break;
    }
  }

  const bound = best <= alphaIn ? UPPER : best >= betaIn ? LOWER : EXACT;
  ctx.table.put(tableIndex, key, nextDepth, best, bound, bestMove);
  return best;
}

export interface FastResult {
  move: number;
  captures: MoveList['captures'];
  score: number;
  depth: number;
  nodes: number;
  ms: number;
}

export function findBestMoveFast(
  s: FastState,
  level: FastLevel,
  botSide: 0 | 1,
  options: FastSearchOptions = {},
): FastResult | null {
  const started = Date.now();
  const budgetMs = options.budgetMs ?? BUDGET_MS[level];
  const widths: Widths = {
    ...NARROW,
    ...options.widths,
    forcing: options.forcing ?? options.widths?.forcing ?? NARROW.forcing,
    isolation: options.isolation ?? options.widths?.isolation ?? NARROW.isolation,
  };
  const ctx: Context = {
    botSide,
    deadline: started + budgetMs,
    nodes: 0,
    table: new TranspositionTable(options.tableBits ?? 16),
    widths,
    pvs: options.pvs === undefined ? true : Boolean(options.pvs),
    useKillers: options.killers === undefined ? true : Boolean(options.killers),
    useHistory: options.history === undefined ? true : Boolean(options.history),
    killers: new Int32Array((MAX_DEPTH + MAX_EXTENSION + 2) * 2).fill(-1),
    history: new Int32Array(2 << 14),
  };
  const root = candidateMoves(s, {
    ...WIDE,
    moves: options.rootMoves ?? MAX_CELLS,
    removals: options.rootRemovals ?? MAX_CELLS + 1,
    forcing: options.forcing ?? WIDE.forcing,
    isolation: options.isolation ?? WIDE.isolation,
  });
  if (root.moves.length === 0) return null;

  let rootMoves = root.moves;
  let best = rootMoves[0];
  let bestScore = -Infinity;
  let reached = 0;

  for (let depth = 1; depth <= (options.maxDepth ?? MAX_DEPTH); depth++) {
    let iterationBest = -1;
    let iterationScore = -Infinity;
    const scored: Array<{ move: number; score: number }> = [];
    try {
      let alpha = -Infinity;
      for (let i = 0; i < rootMoves.length; i++) {
        const move = rootMoves[i];
        const child = cloneFast(s);
        applyMove(child, move, root.captures);
        let score: number;
        if (ctx.pvs && i > 0) {
          score = search(child, depth - 1, 0, alpha, alpha + 1, 1, ctx);
          if (score > alpha) score = search(child, depth - 1, 0, alpha, Infinity, 1, ctx);
        } else score = search(child, depth - 1, 0, alpha, Infinity, 1, ctx);
        scored.push({ move, score });
        if (score > iterationScore) { iterationScore = score; iterationBest = move; }
        if (score > alpha) alpha = score;
      }
    } catch (error) {
      if (!(error instanceof TimeUp)) throw error;
      if (iterationBest >= 0) { best = iterationBest; bestScore = iterationScore; }
      break;
    }

    if (iterationBest >= 0) { best = iterationBest; bestScore = iterationScore; reached = depth; }
    if (Math.abs(bestScore) >= WIN_SCORE || Date.now() - started > budgetMs / 2) break;
    scored.sort((a, b) => b.score - a.score);
    rootMoves = scored.map(entry => entry.move);
  }

  return { move: best, captures: root.captures, score: bestScore, depth: reached, nodes: ctx.nodes, ms: Date.now() - started };
}
