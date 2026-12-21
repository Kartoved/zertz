/**
 * A bot described by a string, so a match can be handed to another process and
 * rebuilt there identically — and so a result always says exactly what played.
 *
 *   random | safe-random | greedy | minimax-easy
 *   fast-strong | fast-700ms | fast-strong:moves=20,removals=5
 */

import { Bot, fastBot, greedyBot, minimaxBot, randomBot, safeRandomBot } from './bots';
import { FastLevel, FastSearchOptions } from './fast/search';
import { Widths } from './fast/moves';

const LEVELS: FastLevel[] = ['easy', 'medium', 'strong', 'hard'];

export function botFromSpec(spec: string): Bot {
  switch (spec) {
    case 'random': return randomBot;
    case 'safe-random': return safeRandomBot;
    case 'greedy': return greedyBot;
    case 'minimax-easy': return minimaxBot('easy');
    case 'minimax-medium': return minimaxBot('medium');
    case 'minimax-hard': return minimaxBot('hard');
  }

  const [head, mods = ''] = spec.split(':');
  const match = /^fast-(easy|medium|strong|hard|\d+ms)$/.exec(head);
  if (!match) throw new Error(`unknown bot: ${spec}`);
  const levelText = match[1];
  const budgetMs = LEVELS.includes(levelText as FastLevel) ? undefined : Number(levelText.slice(0, -2));
  const level = (budgetMs === undefined ? levelText : 'strong') as FastLevel;
  const options: Record<string, number> = {};
  const widths: Partial<Widths> = {};
  let widened = false;

  for (const entry of mods.split(',').filter(Boolean)) {
    const [key, value] = entry.split('=');
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error(`${spec}: ${key} needs a number`);
    if (key === 'moves' || key === 'removals') {
      widths[key] = n;
      widened = true;
    } else options[key] = n;
  }

  const search = options as FastSearchOptions;
  if (budgetMs !== undefined) search.budgetMs = budgetMs;
  if (widened) search.widths = widths;
  return fastBot(level, spec, search);
}
