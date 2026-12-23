import { readFileSync } from 'node:fs';

export const medals = JSON.parse(readFileSync(new URL('../shared/achievements.json', import.meta.url), 'utf8'));
const methods = new Set(['white', 'gray', 'black', 'mixed']);

// Only the main line is part of a completed game. Never count analysis branches.
export function summarizeTree(json) {
  const result = [{}, {}];
  let node;
  try { node = JSON.parse(json)?.children?.[0]; } catch { return result; }
  while (node) {
    const own = result[node.player === 'player1' ? 0 : 1];
    const move = node.move;
    if (move?.type === 'capture') {
      own.jumps = Math.max(own.jumps || 0, 1 + (move.data?.chain?.length || 0));
    }
    if (move?.type === 'placement') {
      const taken = move.data?.isolatedCaptures?.length || 0;
      own.isolation = Math.max(own.isolation || 0, taken);
      if (taken && !node.children?.length) own.lastIsolation = true;
    }
    node = node.children?.[0];
  }
  return result;
}

export function evaluate(games, tournaments, zone) {
  const stats = {};
  const earned = {};
  const sizes = new Set();
  const colors = new Set();
  const local = zone && new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  });
  let streak = 0;
  function add(key) { stats[key] = (stats[key] || 0) + 1; }
  function best(key, value) { stats[key] = Math.max(stats[key] || 0, value); }
  function unlock(at, room, tournament) {
    for (const m of medals) {
      if (!earned[m.id] && stats[m.metric] >= m.target) earned[m.id] = { at, room, tournament };
    }
  }
  for (const g of games) {
    if (![1,2].includes(g.winner) || g.setup_json || !g.user1_id || !g.user2_id || g.user1_id === g.user2_id) continue;
    const side = g.side;
    const won = side === g.winner;
    const move = g.moves[side - 1];
    add('games');
    sizes.add(g.board_size);
    stats.sizes = sizes.size;
    if (g.board_size === 61) add('large');
    if (Number(g.time_control_increment_ms) === -1) add('slow');
    if (won) add('firstWin');
    if (move.jumps) add('firstJump');
    if (!process.env.BETA_END || g.updated_at < new Date(process.env.BETA_END)) add('beta');
    if (g.rated) {
      add('rated');
      if (g.tournament_id) add('arena');
      best('jumps', move.jumps || 0);
      best('isolation', move.isolation || 0);
      const date = local?.format(g.updated_at);
      if (date?.endsWith(' 03')) add('night');
      if (!won) streak = 0;
      else {
        add('wins');
        best('streak', ++streak);
        if (methods.has(g.win_type) || g.win_type === 'fullBoard') {
          if (move.lastIsolation) add('isolatedWins');
          if (methods.has(g.win_type)) {
            add(g.win_type);
            colors.add(g.win_type);
            stats.methods = colors.size;
          }
        }
        if (g.rating1_before != null && g.rating2_before != null) {
          best('upset', (side === 1 ? 1 : -1) * (Math.round(g.rating2_before) - Math.round(g.rating1_before)));
        }
        const clock = Number(side === 1 ? g.clock_p1_ms : g.clock_p2_ms);
        if (clock > 0 && clock < 1000) add('thread');
        if (side === 1 ? g.p1_berserk : g.p2_berserk) add('berserk');
        if (date?.startsWith('2027-01-01')) add('newyear');
      }
    }
    unlock(g.updated_at, g.id);
  }
  for (const t of tournaments) {
    if (t.active < 6 || !t.rated) continue;
    if (t.place <= 3) add('podium');
    if (t.place === 1) add('champion');
    unlock(t.finishes_at, undefined, t.id);
  }
  return { earned, stats };
}

export function validSelection({ favorites, title }, earned) {
  return Array.isArray(favorites) && favorites.length <= 3 &&
    new Set(favorites).size === favorites.length &&
    favorites.every(id => typeof id === 'string' && Object.hasOwn(earned, id)) &&
    (title === null || (Object.hasOwn(earned, title) && medals.some(m => m.id === title && m.title.length)));
}
