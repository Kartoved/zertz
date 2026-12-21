/**
 * Search diagnostics for one book position.
 *
 *   npx vite-node scripts/nodes.ts -- --board=48 --opening=0 --level=strong
 */

import { openingState } from '../src/ai/arena';
import { BOOKS } from '../src/ai/positions/books';
import { toBotMove } from '../src/ai/fast/bridge';
import { FastLevel, FastSearchOptions, findBestMoveFast } from '../src/ai/fast/search';
import { fromGameState } from '../src/ai/fast/state';
import { moveKey } from '../src/ai/apply';

const args = new Map<string, string>();
for (const raw of process.argv.slice(2)) {
  const match = /^--([^=]+)(?:=(.*))?$/.exec(raw);
  if (match) args.set(match[1], match[2] ?? '1');
}

const board = Number(args.get('board') ?? 48) as 37 | 48 | 61;
const opening = Number(args.get('opening') ?? 0);
const level = (args.get('level') ?? 'strong') as FastLevel;
const options: FastSearchOptions = {};
if (args.has('budget')) options.budgetMs = Number(args.get('budget'));
if (args.has('depth')) options.maxDepth = Number(args.get('depth'));
if (args.has('moves')) options.rootMoves = Number(args.get('moves'));
if (args.has('removals')) options.rootRemovals = Number(args.get('removals'));

const state = fromGameState(openingState(board, BOOKS[board][opening]));
const result = findBestMoveFast(state, level, state.side, options);
if (!result) console.log('no legal move');
else {
  console.log({
    move: moveKey(toBotMove(state, result.move, result.captures)),
    score: result.score,
    depth: result.depth,
    nodes: result.nodes,
    ms: result.ms,
    nodesPerSecond: Math.round(result.nodes / Math.max(1, result.ms) * 1000),
  });
}
