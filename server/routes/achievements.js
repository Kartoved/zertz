import { Router } from 'express';
import { pool } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { evaluate, summarizeTree, validSelection } from '../achievements.js';

const eligible = 'winner IN (1,2) AND user1_id IS NOT NULL AND user2_id IS NOT NULL AND user1_id <> user2_id AND setup_json IS NULL';

// Rebuild only players whose completed games, tournament results or local zone changed.
// Keep summaries, never game trees, across requests. Batch the initial backfill.
let players = new Map();
let counts = {};
let expires = 0;
let pending;

async function refresh() {
  const { rows } = await pool.query(`
    WITH games AS (
      SELECT unnest(ARRAY[user1_id, user2_id]) AS uid, updated_at FROM rooms WHERE ${eligible}
    ), totals AS (
      SELECT uid, count(*) AS n, max(updated_at) AS latest FROM games GROUP BY uid
    ), events AS (
      SELECT p.user_id, count(*) AS n, max(t.finishes_at) AS latest
      FROM tournament_players p JOIN tournaments t ON t.id=p.tournament_id
      WHERE t.status='finished' AND t.winner_user_id IS NOT NULL GROUP BY p.user_id
    )
    SELECT u.id, u.achievement_zone AS zone, g.n, g.latest, e.n AS events, e.latest AS finished
    FROM users u LEFT JOIN totals g ON g.uid=u.id LEFT JOIN events e ON e.user_id=u.id`);
  const result = new Map();
  const changed = [];
  for (const row of rows) {
    const key = JSON.stringify(row);
    const cached = players.get(row.id);
    if (cached?.key === key) result.set(row.id, cached);
    else if (!row.n && !row.events) result.set(row.id, { key, earned:{}, stats:{} });
    else changed.push({ ...row, key });
  }
  for (let start = 0; start < changed.length; start += 32) {
    const batch = changed.slice(start, start+32);
    const games = new Map(batch.map(row => [row.id, []]));
    const ids = [...games.keys()];
    let cursor = 0;
    while (true) {
      const page = await pool.query(`
        SELECT r.id,r.user1_id,r.user2_id,r.winner,r.win_type,r.board_size,r.rated,r.updated_at,
          r.time_control_increment_ms,r.clock_p1_ms,r.clock_p2_ms,r.rating1_before,r.rating2_before,
          r.tree_json,tg.tournament_id,tg.p1_berserk,tg.p2_berserk
        FROM (SELECT * FROM rooms WHERE ${eligible} AND id > $2
          AND (user1_id=ANY($1::int[]) OR user2_id=ANY($1::int[])) ORDER BY id LIMIT 100) r
        LEFT JOIN tournament_games tg ON tg.room_id=r.id ORDER BY r.id`, [ids,cursor]);
      for (const { tree_json, ...g } of page.rows) {
        cursor = g.id;
        const moves = summarizeTree(tree_json);
        games.get(g.user1_id)?.push({ ...g, moves, side: 1 });
        games.get(g.user2_id)?.push({ ...g, moves, side: 2 });
      }
      if (page.rows.length < 100) break;
    }
    const events = await pool.query(`
      SELECT * FROM (
        SELECT t.id,t.finishes_at,t.rated,p.user_id,
          count(*) OVER (PARTITION BY t.id)::int AS active,
          row_number() OVER (PARTITION BY t.id ORDER BY (p.user_id=t.winner_user_id) DESC,
            p.score DESC,p.streak DESC,p.rating DESC,p.user_id)::int AS place
        FROM tournament_players p JOIN tournaments t ON t.id=p.tournament_id
        WHERE t.status='finished' AND t.winner_user_id IS NOT NULL AND t.rated AND p.games_played>0
      ) ranked WHERE user_id=ANY($1::int[]) ORDER BY finishes_at,id`, [ids]);
    for (const {id,key,zone} of batch) {
      const history = games.get(id).sort((a,b) => a.updated_at-b.updated_at || a.id-b.id);
      result.set(id, { key, ...evaluate(history, events.rows.filter(t => t.user_id===id), zone) });
    }
  }
  const totals = {};
  for (const { earned } of result.values()) {
    for (const key of Object.keys(earned)) totals[key] = (totals[key] || 0) + 1;
  }
  players = result;
  counts = totals;
  expires = Date.now() + 15000;
}

async function snapshot() {
  if (Date.now() >= expires) pending ??= refresh().finally(() => { pending = null; });
  await pending;
}

async function readCollection(req,res,next) {
  try {
    const id = Number(req.params.id);
    await snapshot();

    const { rows: [prefs] } = await pool.query(
      'SELECT achievement_prefs AS prefs, achievement_zone IS NOT NULL AS localized FROM users WHERE id=$1',[id]);
    if (!prefs) return res.sendStatus(404);
    // Registration can happen within the snapshot's 15-second lifetime.
    if (!players.has(id)) {
      expires = 0;
      await snapshot();
    }
    const player = players.get(id);
    if (!player) return res.sendStatus(404);
    const { favorites = [], title = null } = prefs.prefs || {};
    res.json({ earned:player.earned, stats:player.stats, counts, total:players.size,
      localized:prefs.localized, favorites:favorites.filter(key => player.earned[key]), title:player.earned[title] ? title : null });
  } catch (err) { next(err); }
}

async function updateCollection(req,res,next) {
  try {
    const id = Number(req.params.id);
    if (id !== req.user.id) return res.sendStatus(403);
    const { zone, favorites, title } = req.body;
    if (zone !== undefined) {
      if (typeof zone !== 'string' || !zone || zone.length>80) return res.sendStatus(400);
      try { new Intl.DateTimeFormat('en',{timeZone:zone}); } catch { return res.sendStatus(400); }
      // Register the player's zone once. Viewing another profile cannot change it.
      await pool.query('UPDATE users SET achievement_zone=$2 WHERE id=$1 AND achievement_zone IS NULL',[id,zone]);
      await pending;
      expires = 0;
    } else {
      await snapshot();
      if (!validSelection({favorites,title},players.get(id)?.earned || {})) return res.sendStatus(400);
      await pool.query('UPDATE users SET achievement_prefs=$2 WHERE id=$1',[id,JSON.stringify({favorites,title})]);
    }
    res.sendStatus(204);
  } catch (err) { next(err); }
}

export function createAchievementsRouter(authenticate = authRequired) {
  const router = Router();
  router.get('/:id/achievements', readCollection);
  router.put('/:id/achievements', authenticate, updateCollection);
  return router;
}
export default createAchievementsRouter();
