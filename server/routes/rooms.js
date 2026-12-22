import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { pool } from '../db.js';
import { authRequired, optionalAuth } from '../middleware/auth.js';
import { glicko2Update } from '../utils/glicko2.js';
import { sendPushToUser } from '../utils/pushNotifications.js';
import { indexRoom } from '../explorer.js';
import { verifySubmittedState, computePremoveResponse } from '../utils/verifyState.js';
import { validateSetupState } from '../../shared/explorer/validateSetup.js';
import { parsePremoves, selectPremoveResponse, setNotice, clearNotice } from '../utils/premoveTree.js';
import { pgUtc } from '../utils/pgTime.js';
import { seatLimiter, moveLimiter, createRoomLimiter, chatLimiter, addTimeLimiter } from '../middleware/rateLimits.js';

// How much time a "give opponent more time" press adds, by control type.
// Correspondence games are flagged by increment_ms === -1 (per-move clock that
// resets each turn) → grant a whole extra day; everything else is blitz/rapid → +15s.
const ADD_TIME_CORRESPONDENCE_MS = 24 * 60 * 60 * 1000;
const ADD_TIME_BLITZ_MS = 15 * 1000;

// Lichess-style abort. A timed game's clock does not run until BOTH sides have
// made their first move; meanwhile the side to move has this long to start, or
// the game is aborted (winner 0, win_type 'aborted', no rating change).
// Correspondence (increment -1) gets its whole per-move budget instead.
const ABORT_WINDOW_MS = 30 * 1000;
function firstMoveWindowMs(baseMs, incrementMs) {
  return Number(incrementMs) === -1 ? Number(baseMs) : ABORT_WINDOW_MS;
}

// Aborts the room if its first-move deadline has passed. Atomic (guarded by
// `winner IS NULL`), so concurrent readers can't double-flip it. Returns the
// updated row, or null when nothing changed.
async function abortIfFirstMoveExpired(row) {
  if (row.winner != null || row.clock_running_since != null || row.first_move_deadline == null) return null;
  if (new Date(row.first_move_deadline).getTime() > Date.now()) return null;
  let stateJson = row.state_json;
  try {
    const s = JSON.parse(stateJson);
    s.winner = 'cancelled';
    stateJson = JSON.stringify(s);
  } catch { /* keep as-is */ }
  const res = await pool.query(
    `UPDATE rooms
       SET winner = 0, win_type = 'aborted', state_json = $2,
           first_move_deadline = NULL, updated_at = NOW()
     WHERE id = $1 AND winner IS NULL
     RETURNING *`,
    [row.id, stateJson]
  );
  return res.rows[0] ?? null;
}

// Fire-and-forget indexer call. We never want explorer-side errors to block
// the API response, but we still want to know if it failed.
function fireExplorerIndex(roomId) {
  indexRoom(pool, roomId).catch(err => {
    console.error(`[explorer] indexRoom(${roomId}) failed:`, err);
  });
}

// Applies Glicko-2 to a finished rated room. Idempotent: uses
// `rating1_after IS NULL` as a guard so concurrent callers can't double-rate
// (the second caller's `UPDATE rooms ... WHERE rating1_after IS NULL` will
// affect 0 rows and skip the rest).
//
// Returns the rating delta object or null when no rating change applied
// (unrated room, missing seats, already rated, or any error).
async function applyGlickoForFinishedRoom(roomId, winnerNum) {
  if (winnerNum !== 1 && winnerNum !== 2) return null;
  try {
    const roomRow = await pool.query(
      'SELECT rated, user1_id, user2_id, rating1_after FROM rooms WHERE id = $1',
      [roomId]
    );
    const room = roomRow.rows[0];
    if (!room) return null;
    if (!room.rated || !room.user1_id || !room.user2_id) return null;
    if (room.rating1_after != null) return null; // already rated

    const u1Row = await pool.query(
      'SELECT id, rating, rating_rd, rating_vol, wins, losses, current_streak, best_streak FROM users WHERE id = $1',
      [room.user1_id]
    );
    const u2Row = await pool.query(
      'SELECT id, rating, rating_rd, rating_vol, wins, losses, current_streak, best_streak FROM users WHERE id = $1',
      [room.user2_id]
    );
    const u1 = u1Row.rows[0];
    const u2 = u2Row.rows[0];
    if (!u1 || !u2) return null;

    const score1 = winnerNum === 1 ? 1 : 0;
    const score2 = winnerNum === 2 ? 1 : 0;

    const new1 = glicko2Update(u1.rating, u1.rating_rd, u1.rating_vol, u2.rating, u2.rating_rd, score1);
    const new2 = glicko2Update(u2.rating, u2.rating_rd, u2.rating_vol, u1.rating, u1.rating_rd, score2);

    // Idempotency guard: only the first caller stamps rating1_after.
    const claim = await pool.query(
      `UPDATE rooms
         SET rating1_before=$2, rating2_before=$3, rating1_after=$4, rating2_after=$5
       WHERE id=$1 AND rating1_after IS NULL
       RETURNING id`,
      [roomId, Math.round(u1.rating), Math.round(u2.rating), new1.rating, new2.rating]
    );
    if (claim.rowCount === 0) return null; // someone else got here first

    const streak1 = winnerNum === 1 ? u1.current_streak + 1 : 0;
    const best1 = Math.max(u1.best_streak, streak1);
    await pool.query(
      `UPDATE users SET rating=$2, rating_rd=$3, rating_vol=$4, wins=wins+$5, losses=losses+$6, current_streak=$7, best_streak=$8 WHERE id=$1`,
      [u1.id, new1.rating, new1.rd, new1.vol, score1, score2, streak1, best1]
    );

    const streak2 = winnerNum === 2 ? u2.current_streak + 1 : 0;
    const best2 = Math.max(u2.best_streak, streak2);
    await pool.query(
      `UPDATE users SET rating=$2, rating_rd=$3, rating_vol=$4, wins=wins+$5, losses=losses+$6, current_streak=$7, best_streak=$8 WHERE id=$1`,
      [u2.id, new2.rating, new2.rd, new2.vol, score2, score1, streak2, best2]
    );

    return {
      player1: { before: Math.round(u1.rating), after: new1.rating, delta: new1.rating - Math.round(u1.rating) },
      player2: { before: Math.round(u2.rating), after: new2.rating, delta: new2.rating - Math.round(u2.rating) },
    };
  } catch (err) {
    console.error('Glicko update error:', err);
    return null;
  }
}

const router = Router();

// Get pending invite rooms (rooms where user is creator but opponent hasn't joined yet)
// NOTE: This route must be defined before /:id to avoid matching "pending" as an id
router.get('/pending', authRequired, async (req, res) => {
  try {
    const userId = req.user.id;
    const result = await pool.query(
      `SELECT id, board_size, creator_player, player1_name, player2_name, rated,
              seat_password_hash IS NOT NULL AS requires_password,
              time_control_base_ms, time_control_increment_ms, created_at
       FROM rooms
       WHERE winner IS NULL
         AND ((user1_id = $1 AND user2_id IS NULL) OR (user2_id = $1 AND user1_id IS NULL))
       ORDER BY created_at DESC`,
      [userId]
    );
    res.json(result.rows.map(r => ({
      id: r.id,
      boardSize: r.board_size,
      creatorPlayer: r.creator_player,
      requiresPassword: r.requires_password,
      player1Name: r.player1_name,
      player2Name: r.player2_name,
      rated: r.rated || false,
      timeControlBaseMs: r.time_control_base_ms,
      timeControlIncrementMs: r.time_control_increment_ms,
      createdAt: r.created_at.getTime(),
    })));
  } catch (err) {
    console.error('Get pending rooms error:', err);
    res.status(500).json({ error: 'Failed to get pending rooms' });
  }
});

// Public list of all rooms waiting for an opponent (no auth required)
router.get('/open', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.board_size, r.creator_player, r.player1_name, r.player2_name, r.rated,
              r.seat_password_hash IS NOT NULL AS requires_password,
              r.time_control_base_ms, r.time_control_increment_ms, r.created_at,
              u.rating AS creator_rating, u.country AS creator_country
       FROM rooms r
       LEFT JOIN users u
         ON u.id = CASE WHEN r.creator_player = 1 THEN r.user1_id ELSE r.user2_id END
       WHERE r.winner IS NULL AND (r.user1_id IS NULL OR r.user2_id IS NULL)
       ORDER BY r.created_at DESC
       LIMIT 50`
    );
    res.json(result.rows.map(r => ({
      id: r.id,
      boardSize: r.board_size,
      creatorPlayer: r.creator_player,
      requiresPassword: r.requires_password,
      player1Name: r.player1_name,
      player2Name: r.player2_name,
      rated: r.rated || false,
      timeControlBaseMs: r.time_control_base_ms,
      timeControlIncrementMs: r.time_control_increment_ms,
      createdAt: r.created_at.getTime(),
      creatorRating: r.creator_rating != null ? Math.round(r.creator_rating) : null,
      creatorCountry: r.creator_country || null,
    })));
  } catch (err) {
    console.error('Get open rooms error:', err);
    res.status(500).json({ error: 'Failed to get open rooms' });
  }
});

// Create a new room
router.post('/', createRoomLimiter, optionalAuth, async (req, res) => {
  const {
    boardSize = 37,
    creatorPlayer = 1,
    password = '',
    stateJson,
    treeJson,
    rated = true,
    timeControlBaseMs = null,
    timeControlIncrementMs = null,
    setupJson = null, // custom start position (imported ZIP); null = standard board
  } = req.body;

  if (!stateJson || !treeJson) {
    res.status(400).json({ error: 'Missing state or tree' });
    return;
  }

  // Custom start positions (imported ZIP / editor) are client-supplied; validate
  // the position is well-formed and not pre-decided before trusting it as the
  // starting position of a (possibly rated) game.
  if (setupJson != null) {
    const check = validateSetupState(setupJson, boardSize);
    if (!check.ok) {
      res.status(400).json({ error: `Invalid setup position: ${check.reason}` });
      return;
    }
  }

  const userId = req.user ? req.user.id : null;
  const userCol = creatorPlayer === 1 ? 'user1_id' : 'user2_id';
  const isTimed = Number.isFinite(timeControlBaseMs) && Number.isFinite(timeControlIncrementMs);

  // 24 UTF-16 code units fit bcrypt's 72-byte input limit even for Unicode.
  if (typeof password !== 'string' || password.length > 24 || (password && !password.trim())) {
    return res.status(400).json({ error: 'Invalid room password' });
  }
  if (password && !userId) return res.status(401).json({ error: 'Login required' });

  if (isTimed && !userId) {
    res.status(401).json({ error: 'Timed invite rooms require authentication' });
    return;
  }

  if (isTimed && (timeControlBaseMs <= 0 || (timeControlIncrementMs < 0 && timeControlIncrementMs !== -1))) {
    res.status(400).json({ error: 'Invalid time control values' });
    return;
  }

  try {
    const clockBase = isTimed ? Number(timeControlBaseMs) : null;
    const clockInc = isTimed ? Number(timeControlIncrementMs) : null;
    const now = null;

    const result = await pool.query(
      `INSERT INTO rooms (
         board_size,
         creator_player,
         state_json,
         tree_json,
         rated,
         ${userCol},
         time_control_base_ms,
         time_control_increment_ms,
         clock_p1_ms,
         clock_p2_ms,
         clock_running_since,
         setup_json,
         seat_password_hash
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      [
        boardSize,
        creatorPlayer,
        stateJson,
        treeJson,
        rated && !!userId,
        userId,
        clockBase,
        clockInc,
        clockBase,
        clockBase,
        now,
        setupJson,
        password ? await bcrypt.hash(password, 10) : null,
      ]
    );

    res.json({ id: result.rows[0].id });
  } catch (err) {
    console.error('Error creating room:', err);
    res.status(500).json({ error: 'Failed to create room' });
  }
});

// Get active rooms for a specific player username (for spectating)
// All active rooms (no username filter). Optional ?username= narrows the list.
router.get('/active', async (req, res) => {
  const { username } = req.query;
  const params = [];
  let where = 'WHERE winner IS NULL AND user2_id IS NOT NULL';
  if (username) {
    where += ' AND (player1_name = $1 OR player2_name = $1)';
    params.push(username);
  }
  try {
    const result = await pool.query(
      `SELECT id, board_size, player1_name, player2_name, updated_at
         FROM rooms
         ${where}
        ORDER BY updated_at DESC
        LIMIT 100`,
      params
    );
    res.json(result.rows.map(r => ({
      id: String(r.id),
      playerNames: { player1: r.player1_name, player2: r.player2_name },
      updatedAt: r.updated_at.getTime(),
      moveCount: 0,
      winner: null,
      winType: null,
      boardSize: r.board_size,
      isOnline: true,
    })));
  } catch (err) {
    console.error('Get active rooms error:', err);
    res.status(500).json({ error: 'Failed to get active rooms' });
  }
});

// Back-compat: /active/:username — same as /active?username=...
router.get('/active/:username', async (req, res) => {
  const { username } = req.params;
  try {
    const result = await pool.query(
      `SELECT id, board_size, player1_name, player2_name, updated_at
       FROM rooms
       WHERE winner IS NULL
         AND user2_id IS NOT NULL
         AND (player1_name = $1 OR player2_name = $1)
       ORDER BY updated_at DESC
       LIMIT 20`,
      [username]
    );
    res.json(result.rows.map(r => ({
      id: String(r.id),
      playerNames: { player1: r.player1_name, player2: r.player2_name },
      updatedAt: r.updated_at.getTime(),
      moveCount: 0,
      winner: null,
      winType: null,
      boardSize: r.board_size,
      isOnline: true,
    })));
  } catch (err) {
    console.error('Get active rooms by username error:', err);
    res.status(500).json({ error: 'Failed to get active rooms' });
  }
});

// ZERTZ TV: live games to broadcast on the main menu. Returns in-progress
// games with at least 2 moves played (moveNumber >= 3) — this filters out open
// challenge rooms and just-joined games with no play yet. Ordered so real-time
// games lead and correspondence games trail, most-recently-moved first.
// When nothing is live, `fallback` carries the most recent finished game
// (with its tree) so the client can auto-replay it. `optionalAuth` lets us
// rank the viewer's own games last (others are more interesting to discover)
// while still including them — at low population your own game may be the only
// live one, and an empty TV is exactly what we're avoiding.
// Must be defined before /:id so Express doesn't match "tv" as an id.
router.get('/tv', optionalAuth, async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const mapCommon = (r) => ({
    id: String(r.id),
    boardSize: r.board_size,
    playerNames: { player1: r.player1_name, player2: r.player2_name },
    ratings: {
      player1: r.r1 != null ? Math.round(r.r1) : null,
      player2: r.r2 != null ? Math.round(r.r2) : null,
    },
    countries: { player1: r.c1 || null, player2: r.c2 || null },
    stateJson: r.state_json,
  });
  try {
    const params = [];
    // realtime first, correspondence last; then (if signed in) others' games
    // before the viewer's own; then most-recently-moved first.
    const orderParts = [
      `(CASE WHEN r.time_control_increment_ms = -1 OR r.time_control_base_ms IS NULL THEN 1 ELSE 0 END) ASC`,
    ];
    if (viewerId) {
      params.push(viewerId);
      orderParts.push(`(CASE WHEN r.user1_id = $1 OR r.user2_id = $1 THEN 1 ELSE 0 END) ASC`);
    }
    orderParts.push('r.updated_at DESC');
    const liveResult = await pool.query(
      `SELECT r.id, r.board_size, r.player1_name, r.player2_name, r.state_json,
              r.time_control_base_ms, r.time_control_increment_ms, r.updated_at,
              u1.rating AS r1, u1.country AS c1,
              u2.rating AS r2, u2.country AS c2
         FROM rooms r
         LEFT JOIN users u1 ON u1.id = r.user1_id
         LEFT JOIN users u2 ON u2.id = r.user2_id
        WHERE r.winner IS NULL AND (r.state_json::jsonb->>'moveNumber')::int >= 3
        ORDER BY ${orderParts.join(', ')}
        LIMIT 12`,
      params
    );

    const live = liveResult.rows.map(r => ({
      ...mapCommon(r),
      timeControl: { baseMs: r.time_control_base_ms, incMs: r.time_control_increment_ms },
      isCorrespondence: r.time_control_increment_ms === -1 || r.time_control_base_ms == null,
      updatedAt: r.updated_at.getTime(),
    }));

    let fallback = null;
    if (live.length === 0) {
      const fbResult = await pool.query(
        `SELECT r.id, r.board_size, r.player1_name, r.player2_name, r.state_json, r.tree_json,
                u1.rating AS r1, u1.country AS c1,
                u2.rating AS r2, u2.country AS c2
           FROM rooms r
           LEFT JOIN users u1 ON u1.id = r.user1_id
           LEFT JOIN users u2 ON u2.id = r.user2_id
          WHERE r.winner IS NOT NULL AND (r.state_json::jsonb->>'moveNumber')::int >= 3
          ORDER BY r.updated_at DESC
          LIMIT 1`
      );
      if (fbResult.rows.length > 0) {
        const r = fbResult.rows[0];
        fallback = { ...mapCommon(r), treeJson: r.tree_json };
      }
    }

    res.json({ live, fallback });
  } catch (err) {
    console.error('Get TV games error:', err);
    res.status(500).json({ error: 'Failed to get TV games' });
  }
});

// Lightweight "did anything change?" check used by pollRoom to skip a full
// fetch when the room is unchanged. Returns { updatedAt, winner } only.
// Must be defined before /:id so Express doesn't match "head" as an id.
router.get('/:id/head', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      'SELECT updated_at, winner FROM rooms WHERE id = $1',
      [id]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }
    const row = result.rows[0];
    res.json({
      updatedAt: row.updated_at.getTime(),
      winner: row.winner,
    });
  } catch (err) {
    console.error('Error getting room head:', err);
    res.status(500).json({ error: 'Failed to get room head' });
  }
});

router.get('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('SELECT * FROM rooms WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    let row = result.rows[0];

    const aborted = await abortIfFirstMoveExpired(row);
    if (aborted) row = aborted;

    const canTimeoutByRead =
      row.winner == null &&
      row.time_control_base_ms != null &&
      row.time_control_increment_ms != null &&
      row.clock_running_since != null;

    if (canTimeoutByRead) {
      const nowMs = Date.now();
      const startedMs = new Date(row.clock_running_since).getTime();
      const elapsedMs = Math.max(0, nowMs - startedMs);
      const baseMs = Number(row.time_control_base_ms);
      const p1Ms = row.clock_p1_ms == null ? baseMs : Number(row.clock_p1_ms);
      const p2Ms = row.clock_p2_ms == null ? baseMs : Number(row.clock_p2_ms);
      const movingPlayer = row.current_player === 1 ? 1 : 2;
      const remaining = movingPlayer === 1 ? p1Ms - elapsedMs : p2Ms - elapsedMs;

      if (remaining <= 0) {
        const winner = movingPlayer === 1 ? 2 : 1;
        // `AND winner IS NULL` makes the timeout transition atomic — two
        // concurrent readers racing to detect the same timeout won't both
        // flip the row and won't both trigger explorer indexing / Glicko.
        const timeoutResult = await pool.query(
          `UPDATE rooms
             SET winner = $2,
                 win_type = 'time',
                 current_player = $3,
                 clock_p1_ms = $4,
                 clock_p2_ms = $5,
                 clock_running_since = NULL,
                 updated_at = NOW()
           WHERE id = $1 AND winner IS NULL
           RETURNING *`,
          [
            id,
            winner,
            winner,
            movingPlayer === 1 ? 0 : p1Ms,
            movingPlayer === 2 ? 0 : p2Ms,
          ]
        );
        if (timeoutResult.rows.length > 0) {
          row = timeoutResult.rows[0];
          fireExplorerIndex(id);
          // Apply Glicko for timed games — without this, a player losing on
          // time would skip the rating update entirely.
          await applyGlickoForFinishedRoom(id, winner);
          // Re-fetch ratings columns now that they may have been stamped.
          const refreshed = await pool.query(
            `SELECT rating1_before, rating1_after, rating2_before, rating2_after FROM rooms WHERE id = $1`,
            [id]
          );
          if (refreshed.rows.length > 0) {
            row.rating1_before = refreshed.rows[0].rating1_before;
            row.rating1_after = refreshed.rows[0].rating1_after;
            row.rating2_before = refreshed.rows[0].rating2_before;
            row.rating2_after = refreshed.rows[0].rating2_after;
          }
        } else {
          // Another reader already flipped the row — pull the up-to-date copy.
          const refreshed = await pool.query('SELECT * FROM rooms WHERE id = $1', [id]);
          if (refreshed.rows.length > 0) row = refreshed.rows[0];
        }
      }
    }

    // Fetch both player ratings and countries in one query.
    let user1Rating = null;
    let user2Rating = null;
    let user1Country = null;
    let user2Country = null;
    const playerIds = [row.user1_id, row.user2_id].filter(Boolean);
    if (playerIds.length > 0) {
      const uRatings = await pool.query(
        'SELECT id, rating, country FROM users WHERE id = ANY($1::int[])',
        [playerIds]
      );
      for (const u of uRatings.rows) {
        if (String(u.id) === String(row.user1_id)) {
          user1Rating = Math.round(u.rating);
          user1Country = u.country || null;
        }
        if (String(u.id) === String(row.user2_id)) {
          user2Rating = Math.round(u.rating);
          user2Country = u.country || null;
        }
      }
    }

    const ratingDelta = (row.rating1_before != null && row.rating1_after != null) ? {
      player1: { before: Math.round(row.rating1_before), after: Math.round(row.rating1_after), delta: Math.round(row.rating1_after) - Math.round(row.rating1_before) },
      player2: { before: Math.round(row.rating2_before), after: Math.round(row.rating2_after), delta: Math.round(row.rating2_after) - Math.round(row.rating2_before) },
    } : null;

    // Arena metadata: if this room is a tournament game, expose the tournament id
    // + per-seat berserk flags so the client can render the arena UI.
    let tournamentId = null;
    let berserk = null;
    const tgRow = await pool.query(
      'SELECT tournament_id, p1_berserk, p2_berserk FROM tournament_games WHERE room_id = $1',
      [row.id]
    );
    if (tgRow.rows.length > 0) {
      tournamentId = tgRow.rows[0].tournament_id;
      berserk = { player1: tgRow.rows[0].p1_berserk, player2: tgRow.rows[0].p2_berserk };
    }

    res.json({
      id: row.id,
      boardSize: row.board_size,
      currentPlayer: row.current_player,
      creatorPlayer: row.creator_player || 1,
      requiresPassword: !!row.seat_password_hash,
      winner: row.winner,
      winType: row.win_type,
      stateJson: row.state_json,
      treeJson: row.tree_json,
      playerNames: { player1: row.player1_name, player2: row.player2_name },
      createdAt: row.created_at.getTime(),
      updatedAt: row.updated_at.getTime(),
      rated: row.rated || false,
      user1Id: row.user1_id || null,
      user2Id: row.user2_id || null,
      user1Rating,
      user2Rating,
      user1Country,
      user2Country,
      ratingDelta,
      timeControlBaseMs: row.time_control_base_ms,
      timeControlIncrementMs: row.time_control_increment_ms,
      clockP1Ms: row.clock_p1_ms,
      clockP2Ms: row.clock_p2_ms,
      clockRunningSince: row.clock_running_since ? row.clock_running_since.getTime() : null,
      firstMoveDeadline: row.first_move_deadline ? row.first_move_deadline.getTime() : null,
      setupJson: row.setup_json || null,
      tournamentId,
      berserk,
    });
  } catch (err) {
    console.error('Error getting room:', err);
    res.status(500).json({ error: 'Failed to get room' });
  }
});

// POST /:id/berserk — arena berserk: halve your own clock for a shot at +1
// tournament point on a win. Allowed only before you've made your first move.
router.post('/:id/berserk', authRequired, async (req, res) => {
  const roomId = parseInt(req.params.id, 10);
  const userId = req.user.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roomRes = await client.query(
      `SELECT id, user1_id, user2_id, winner, state_json,
              clock_p1_ms, clock_p2_ms, time_control_base_ms
       FROM rooms WHERE id = $1 FOR UPDATE`,
      [roomId]
    );
    if (roomRes.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Room not found' }); }
    const room = roomRes.rows[0];

    const tgRes = await client.query(
      `SELECT id, p1_berserk, p2_berserk FROM tournament_games
       WHERE room_id = $1 AND scored = false FOR UPDATE`,
      [roomId]
    );
    if (tgRes.rows.length === 0) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Not an arena game' }); }
    const tg = tgRes.rows[0];

    if (room.winner != null) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Game already finished' }); }

    let seat = null;
    if (room.user1_id === userId) seat = 1;
    else if (room.user2_id === userId) seat = 2;
    if (!seat) { await client.query('ROLLBACK'); return res.status(403).json({ error: 'Not a player' }); }

    if ((seat === 1 && tg.p1_berserk) || (seat === 2 && tg.p2_berserk)) {
      await client.query('ROLLBACK'); return res.status(400).json({ error: 'Already berserked' });
    }

    // Only before your first move. state.moveNumber starts at 1 and increments
    // per completed turn, so player1 hasn't moved iff moveNumber === 1 and
    // player2 iff moveNumber <= 2.
    let moveNumber = 1;
    try { moveNumber = JSON.parse(room.state_json).moveNumber ?? 1; } catch { /* keep default */ }
    const canBerserk = seat === 1 ? moveNumber === 1 : moveNumber <= 2;
    if (!canBerserk) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Too late to berserk' }); }

    // Halve the caller's clock and flag the berserk (scoring reads the flag).
    const clockCol = seat === 1 ? 'clock_p1_ms' : 'clock_p2_ms';
    const berserkCol = seat === 1 ? 'p1_berserk' : 'p2_berserk';
    const currentMs = Number(seat === 1 ? room.clock_p1_ms : room.clock_p2_ms) || Number(room.time_control_base_ms);
    const halved = Math.floor(currentMs / 2);
    await client.query(`UPDATE rooms SET ${clockCol} = $2, updated_at = NOW() WHERE id = $1`, [roomId, halved]);
    await client.query(`UPDATE tournament_games SET ${berserkCol} = true WHERE id = $1`, [tg.id]);

    await client.query('COMMIT');
    res.json({ ok: true, seat, clockMs: halved });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('POST /rooms/:id/berserk error:', err);
    res.status(500).json({ error: 'Berserk failed' });
  } finally {
    client.release();
  }
});

// Update room state (after each move)
router.put('/:id/state', moveLimiter, authRequired, async (req, res) => {
  const { id } = req.params;
  const { stateJson, treeJson, currentPlayer, winner, winType, isUndo } = req.body;

  const roomCheck = await pool.query(
    `SELECT
      board_size,
      current_player,
      winner,
      user1_id,
      user2_id,
      time_control_base_ms,
      time_control_increment_ms,
      clock_p1_ms,
      clock_p2_ms,
      clock_running_since,
      first_move_deadline,
      setup_json,
      state_json
     FROM rooms
     WHERE id = $1`,
    [id]
  );

  if (roomCheck.rows.length === 0) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const room = roomCheck.rows[0];

  // A first move submitted after the abort deadline is too late — abort instead.
  if (await abortIfFirstMoveExpired({ ...room, id: Number(id) })) {
    res.status(400).json({ error: 'Партия отменена: первый ход не сделан вовремя', aborted: true });
    return;
  }

  if (room.winner !== null) {
    res.status(400).json({ error: 'Игра уже завершена' });
    return;
  }

  // Derive playerIndex from the authenticated user's seat — never trust the body.
  const authUserId = Number(req.user.id);
  let playerIndex = null;
  if (room.user1_id && Number(room.user1_id) === authUserId) playerIndex = 1;
  else if (room.user2_id && Number(room.user2_id) === authUserId) playerIndex = 2;

  if (!playerIndex) {
    res.status(403).json({ error: 'Нельзя ходить за другого игрока' });
    return;
  }
  // A player may resign on any turn; every other submission must be on their turn.
  if (winType !== 'surrender' && room.current_player !== playerIndex) {
    res.status(403).json({ error: 'Не ваш ход' });
    return;
  }

  // Verify that the client-submitted state matches what we'd derive by replaying
  // the tree on the server. Prevents tampering with captures/winner/etc on the
  // way to a rated outcome.
  const verifyResult = verifySubmittedState({
    stateJson,
    treeJson,
    boardSize: room.board_size,
    winType,
    playerIndex,
    setupJson: room.setup_json,
    previousStateJson: isUndo ? null : room.state_json,
    currentPlayer,
  });
  if (!verifyResult.ok) {
    console.warn(`[rooms] state verification failed for room ${id}, player ${playerIndex}: ${verifyResult.reason}`);
    res.status(400).json({ error: 'Состояние не прошло проверку', reason: verifyResult.reason });
    return;
  }

  let nextWinner = winner;
  let nextWinType = winType;
  let nextCurrentPlayer = currentPlayer;
  let nextClockP1 = room.clock_p1_ms;
  let nextClockP2 = room.clock_p2_ms;
  let nextClockRunningSince = room.clock_running_since ? new Date() : null;

  const isTimedGame =
    room.time_control_base_ms != null &&
    room.time_control_increment_ms != null &&
    room.clock_running_since != null;

  // For undo moves: preserve both clock values as-is; only restart clockRunningSince
  // so the restored player's clock begins ticking from now (no time penalty for either side).
  // Surrender ends the game immediately (winner already set to the opponent) — skip the
  // per-move clock deduction so it can't be submitted on the opponent's turn and wrongly
  // trip a time-forfeit; the clock is stopped below via the `nextWinner` guard.
  if (isTimedGame && !isUndo && winType !== 'surrender') {
    const nowMs = Date.now();
    const startedMs = new Date(room.clock_running_since).getTime();
    const elapsedMs = Math.max(0, nowMs - startedMs);
    const movingPlayer = room.current_player === 1 ? 1 : 2;
    const baseMs = Number(room.time_control_base_ms);
    const incrementMs = Number(room.time_control_increment_ms);
    const p1Before = room.clock_p1_ms == null ? baseMs : Number(room.clock_p1_ms);
    const p2Before = room.clock_p2_ms == null ? baseMs : Number(room.clock_p2_ms);

    const didTurnPass = room.current_player !== nextCurrentPlayer;

    if (movingPlayer === 1) {
      const afterSpent = p1Before - elapsedMs;
      if (afterSpent <= 0) {
        nextClockP1 = 0;
        nextClockP2 = p2Before;
        nextWinner = 2;
        nextWinType = 'time';
        nextCurrentPlayer = 2;
        nextClockRunningSince = null;
      } else {
        if (didTurnPass && incrementMs === -1) {
          nextClockP1 = baseMs;
        } else {
          nextClockP1 = afterSpent + (didTurnPass ? incrementMs : 0);
        }
        nextClockP2 = p2Before;
      }
    } else {
      const afterSpent = p2Before - elapsedMs;
      if (afterSpent <= 0) {
        nextClockP1 = p1Before;
        nextClockP2 = 0;
        nextWinner = 1;
        nextWinType = 'time';
        nextCurrentPlayer = 1;
        nextClockRunningSince = null;
      } else {
        nextClockP1 = p1Before;
        if (didTurnPass && incrementMs === -1) {
          nextClockP2 = baseMs;
        } else {
          nextClockP2 = afterSpent + (didTurnPass ? incrementMs : 0);
        }
      }
    }

    if (!nextWinner) {
      nextClockRunningSince = new Date();
    }
  }

  // Opening phase (clock not yet running): no time is deducted. White's first
  // move hands Black a fresh abort deadline; Black's first move starts the clock.
  let nextFirstMoveDeadline = room.first_move_deadline;
  if (!isTimedGame && room.time_control_base_ms != null && room.time_control_increment_ms != null && !isUndo) {
    const didTurnPass = room.current_player !== nextCurrentPlayer;
    let submittedMoveNumber = 1;
    try { submittedMoveNumber = JSON.parse(stateJson).moveNumber ?? 1; } catch { /* keep default */ }
    // Games from a custom position (setup_json) don't start at move 1.
    let startMoveNumber = 1;
    if (room.setup_json) {
      try { startMoveNumber = JSON.parse(room.setup_json).moveNumber ?? 1; } catch { /* keep default */ }
    }
    if (didTurnPass && submittedMoveNumber >= startMoveNumber + 2) {
      nextFirstMoveDeadline = null;
      nextClockRunningSince = new Date();
    } else if (didTurnPass) {
      nextFirstMoveDeadline = new Date(Date.now() + firstMoveWindowMs(room.time_control_base_ms, room.time_control_increment_ms));
    }
  }

  if (nextWinner) {
    nextClockRunningSince = null;
    nextFirstMoveDeadline = null;
  }

  // A competing request may have handed off the turn since the initial SELECT.
  // Never let a late placement restore the previous player or reopen a game.
  const saved = await pool.query(
    `UPDATE rooms SET
       state_json = $2,
       tree_json = $3,
       current_player = $4,
       winner = $5,
       seat_password_hash = CASE WHEN $5::integer IS NULL THEN seat_password_hash ELSE NULL END,
       win_type = $6,
       clock_p1_ms = $7,
       clock_p2_ms = $8,
       clock_running_since = $9,
       first_move_deadline = $10,
       updated_at = NOW()
     WHERE id = $1 AND winner IS NULL
       AND current_player = $11 AND state_json = $12`,
    [
      id,
      stateJson,
      treeJson,
      nextCurrentPlayer,
      nextWinner,
      nextWinType,
      nextClockP1,
      nextClockP2,
      // Bare-UTC strings: a JS Date would be serialized in the host's local
      // timezone into these `timestamp without time zone` columns.
      nextClockRunningSince ? pgUtc(new Date(nextClockRunningSince).getTime()) : null,
      nextFirstMoveDeadline ? pgUtc(new Date(nextFirstMoveDeadline).getTime()) : null,
      room.current_player,
      room.state_json,
    ]
  );
  if (!saved.rowCount) {
    res.status(409).json({ error: 'Позиция уже изменилась' });
    return;
  }

  let ratingDelta = null;

  // Index the finished game for the opening explorer (fire-and-forget;
  // skips cancelled games via indexRoom's own checks).
  if (nextWinner && nextWinType !== 'cancelled') {
    fireExplorerIndex(id);
  }

  // Glicko-2 rating update for rated games when winner is determined (not for cancelled games)
  if (nextWinner && nextWinType !== 'cancelled') {
    ratingDelta = await applyGlickoForFinishedRoom(id, nextWinner);
  }

  // Try to auto-execute a conditional pre-move for the player whose turn just started.
  // Only runs for correspondence games (incrementMs === -1) and when the live move
  // didn't end the game.
  let autoTriggered = false;
  if (!nextWinner && nextCurrentPlayer && playerIndex) {
    try {
      autoTriggered = await tryAutoExecutePremove(id, nextCurrentPlayer, playerIndex);
    } catch (err) {
      console.error('Premove auto-execute error:', err);
    }
  }

  // Push notification to the opponent (next player to move).
  // If a pre-move auto-fired, the "next player to move" is now the original mover —
  // notify them instead.
  if (!nextWinner) {
    try {
      // Re-read current_player after possible auto-execute
      const nowRow = await pool.query('SELECT current_player, player1_name, player2_name FROM rooms WHERE id = $1', [id]);
      if (nowRow.rows.length > 0) {
        const { current_player, player1_name, player2_name } = nowRow.rows[0];
        const opponentId = current_player === 1 ? room.user1_id : room.user2_id;
        if (opponentId) {
          const moverName = autoTriggered
            ? (current_player === 1 ? player2_name : player1_name)
            : (playerIndex === 1 ? player1_name : player2_name);
          sendPushToUser(opponentId, {
            type: 'your_turn',
            title: 'Zertz',
            body: `${moverName} сделал ход — твоя очередь!`,
            roomId: id,
          });
        }
      }
    } catch (err) {
      console.error('push turn notify error:', err);
    }
  }

  res.json({ ok: true, ratingDelta });
});

// ==================== Pre-move auto-execution ====================

function findDeepestMainLineNode(node) {
  let current = node;
  while (current && Array.isArray(current.children) && current.children.length > 0) {
    current = current.children[0];
  }
  return current;
}

// Returns true if a pre-move was auto-triggered (and the room state changed).
// Runs inside a transaction with SELECT FOR UPDATE so concurrent PUT /state
// calls can't both fire the same pre-move.
async function tryAutoExecutePremove(roomId, ownerPlayer, opponentPlayer) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `SELECT premoves_json, tree_json, board_size, time_control_increment_ms, time_control_base_ms,
              clock_p1_ms, clock_p2_ms, user1_id, user2_id, setup_json
       FROM rooms WHERE id = $1
       FOR UPDATE`,
      [roomId]
    );
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    const room = result.rows[0];

    // Only correspondence games (clock resets each turn).
    const incrementMs = Number(room.time_control_increment_ms);
    if (incrementMs !== -1) {
      await client.query('ROLLBACK');
      return false;
    }

    const premoves = parsePremoves(room.premoves_json);
    const ownerSide = ownerPlayer === 1 ? 'player1' : 'player2';
    const tree = premoves[ownerSide];
    if (!tree || !Array.isArray(tree.children) || tree.children.length === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    // Extract the just-played move from the game tree (deepest main-line node).
    let gameTree;
    try {
      gameTree = JSON.parse(room.tree_json);
    } catch {
      await client.query('ROLLBACK');
      return false;
    }
    const lastNode = findDeepestMainLineNode(gameTree);
    if (!lastNode || !lastNode.move) {
      await client.query('ROLLBACK');
      return false;
    }

    const selection = selectPremoveResponse(tree, lastNode.move);

    // No reply to fire: opponent went off-plan (prune + notify) or the branch
    // simply ran out (end quietly). Either way clear the owner's tree.
    if (selection.action !== 'fire') {
      premoves[ownerSide] = null;
      if (selection.action === 'prune') {
        setNotice(premoves, ownerSide, { type: 'pruned', reason: selection.reason });
      }
      await client.query('UPDATE rooms SET premoves_json = $2 WHERE id = $1', [roomId, JSON.stringify(premoves)]);
      await client.query('COMMIT');
      return false;
    }

    const response = selection.response;

    // Server-authoritative: replay the tree, confirm the live position matches
    // what the pre-move was built against, and compute the response state with
    // the shared engine — never trust the client-precomputed state.
    const computed = computePremoveResponse({
      treeJson: room.tree_json,
      boardSize: room.board_size,
      expectedPreStateJson: selection.expectedPreStateJson,
      responseMove: response.move,
      setupJson: room.setup_json,
    });
    if (!computed.ok) {
      // Position diverged (transposition / stale anchor) or move inapplicable —
      // drop the owner's tree rather than fire a stale/illegal move.
      console.warn(`[premove] not fired (room ${roomId}, player ${ownerPlayer}): ${computed.reason}`);
      premoves[ownerSide] = null;
      setNotice(premoves, ownerSide, { type: 'pruned', reason: computed.reason });
      await client.query('UPDATE rooms SET premoves_json = $2 WHERE id = $1', [roomId, JSON.stringify(premoves)]);
      await client.query('COMMIT');
      return false;
    }

    // Refuse to auto-trigger a winning response — let the player deliver the win.
    if (computed.winner != null) {
      premoves[ownerSide] = null;
      setNotice(premoves, ownerSide, { type: 'pruned', reason: 'winning-move-not-auto-fired' });
      await client.query('UPDATE rooms SET premoves_json = $2 WHERE id = $1', [roomId, JSON.stringify(premoves)]);
      await client.query('COMMIT');
      return false;
    }

    // Append the response node to the game tree.
    const responseNode = {
      id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      moveNumber: (lastNode.moveNumber ?? 0) + 1,
      player: response.player,
      move: response.move,
      notation: response.notation,
      children: [],
      parent: null,
      isMainLine: lastNode.children.length === 0,
    };
    if (!Array.isArray(lastNode.children)) lastNode.children = [];
    lastNode.children.push(responseNode);

    // Shift the tree down: the subtree below the fired response becomes the new
    // root (deeper branches preserved); off-track opponent siblings are pruned.
    premoves[ownerSide] = selection.newTree;
    setNotice(premoves, ownerSide, { type: 'fired', notation: response.notation });

    const baseMs = Number(room.time_control_base_ms);
    let nextClockP1 = room.clock_p1_ms == null ? baseMs : Number(room.clock_p1_ms);
    let nextClockP2 = room.clock_p2_ms == null ? baseMs : Number(room.clock_p2_ms);
    if (opponentPlayer === 1) nextClockP1 = baseMs;
    else nextClockP2 = baseMs;

    await client.query(
      `UPDATE rooms SET
         state_json = $2,
         tree_json = $3,
         current_player = $4,
         clock_p1_ms = $5,
         clock_p2_ms = $6,
         clock_running_since = NOW(),
         first_move_deadline = NULL,
         premoves_json = $7,
         updated_at = NOW()
       WHERE id = $1`,
      [
        roomId,
        computed.stateJson,
        JSON.stringify(gameTree),
        computed.currentPlayer,
        nextClockP1,
        nextClockP2,
        JSON.stringify(premoves),
      ]
    );

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Update player name — only the user sitting in that seat may rename it.
router.put('/:id/players/:index', authRequired, async (req, res) => {
  const { id, index } = req.params;
  const { name } = req.body;
  const playerIndex = parseInt(index, 10);

  if (playerIndex !== 1 && playerIndex !== 2) {
    res.status(400).json({ error: 'Invalid player index' });
    return;
  }
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Invalid name' });
    return;
  }

  const seatResult = await pool.query(
    `SELECT user1_id, user2_id FROM rooms WHERE id = $1`,
    [id]
  );
  if (seatResult.rows.length === 0) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  const { user1_id, user2_id } = seatResult.rows[0];
  const seatOwner = playerIndex === 1 ? user1_id : user2_id;
  const authUserId = Number(req.user.id);
  // Free seats get a name only when the join succeeds.
  if (seatOwner == null || Number(seatOwner) !== authUserId) {
    res.status(403).json({ error: 'Это место занято другим игроком' });
    return;
  }

  try {
    const column = playerIndex === 1 ? 'player1_name' : 'player2_name';
    const cleanName = name.trim().slice(0, 64);
    await pool.query(
      `UPDATE rooms SET ${column} = $2, updated_at = NOW() WHERE id = $1`,
      [id, cleanName]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Update player name error:', err);
    res.status(500).json({ error: 'Failed to update player name' });
  }
});

// Join room as authenticated user (assign user_id to correct slot)
router.put('/:id/join', authRequired, seatLimiter, async (req, res) => {
  const { id } = req.params;
  const { playerIndex, password } = req.body;
  const userId = req.user ? req.user.id : null;

  if (!userId || (playerIndex !== 1 && playerIndex !== 2)) {
    res.status(400).json({ error: 'Invalid join request' });
    return;
  }

  try {
    const roomResult = await pool.query('SELECT user1_id, user2_id, seat_password_hash FROM rooms WHERE id = $1', [id]);
    if (roomResult.rows.length === 0) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    const room = roomResult.rows[0];
    const targetSeatUserId = playerIndex === 1 ? room.user1_id : room.user2_id;
    const otherSeatUserId = playerIndex === 1 ? room.user2_id : room.user1_id;

    if (targetSeatUserId && Number(targetSeatUserId) !== Number(userId)) {
      res.status(409).json({ error: 'Это место уже занято' });
      return;
    }
    if (otherSeatUserId && Number(otherSeatUserId) === Number(userId)) {
      res.status(409).json({ error: 'Вы уже заняли другое место в этой комнате' });
      return;
    }

    if (targetSeatUserId == null) {
      if (room.seat_password_hash && (
        typeof password !== 'string' || !password || password.length > 24 ||
        !(await bcrypt.compare(password, room.seat_password_hash))
      )) {
        return res.status(403).json({ error: 'Invalid room password' });
      }

      // Only one challenger may win the seat. Once both players are bound,
      // reconnects use their accounts and the password is no longer needed.
      const col = playerIndex === 1 ? 'user1_id' : 'user2_id';
      const other = playerIndex === 1 ? 'user2_id' : 'user1_id';
      const name = playerIndex === 1 ? 'player1_name' : 'player2_name';
      const claimed = await pool.query(
        `UPDATE rooms SET ${col} = $2, ${name} = $3, updated_at = NOW(), seat_password_hash = NULL
         WHERE id = $1 AND winner IS NULL AND ${col} IS NULL AND ${other} IS DISTINCT FROM $2
           AND seat_password_hash IS NOT DISTINCT FROM $4`,
        [id, userId, req.user.username, room.seat_password_hash]
      );
      if (!claimed.rowCount) return res.status(409).json({ error: 'Seat unavailable' });
    }

    // Both seats filled → open the first-move window (the clock itself starts
    // only after both sides' first moves; see PUT /:id/state). Re-joins don't
    // reset it: the deadline is only set while still NULL.
    await pool.query(`
      UPDATE rooms
      SET first_move_deadline = NOW() + make_interval(secs => (
        CASE WHEN time_control_increment_ms = -1 THEN time_control_base_ms ELSE ${ABORT_WINDOW_MS} END
      )::double precision / 1000)
      WHERE id = $1
        AND time_control_base_ms IS NOT NULL
        AND clock_running_since IS NULL
        AND first_move_deadline IS NULL
        AND user1_id IS NOT NULL
        AND user2_id IS NOT NULL
        AND winner IS NULL
    `, [id]);

    res.json({ ok: true });
  } catch (err) {
    console.error('Join room error:', err);
    res.status(500).json({ error: 'Failed to join room' });
  }
});

// Get chat messages for a room
router.get('/:id/messages', async (req, res) => {
  const { id } = req.params;
  const { after } = req.query;

  let query = 'SELECT * FROM chat_messages WHERE room_id = $1';
  const params = [id];

  if (after) {
    query += ' AND id > $2';
    params.push(after);
  }

  query += ' ORDER BY created_at ASC';
  try {
    const result = await pool.query(query, params);
    res.json(result.rows.map(row => ({
      id: row.id,
      playerIndex: row.player_index,
      message: row.message,
      moveNumber: row.move_number,
      createdAt: row.created_at.getTime(),
    })));
  } catch (err) {
    console.error('Get chat messages error:', err);
    res.status(500).json({ error: 'Failed to get messages' });
  }
});

// Send chat message to a room — only seated players may post, and the
// playerIndex is derived from the authenticated user (never trusted from body).
router.post('/:id/messages', chatLimiter, authRequired, async (req, res) => {
  const { id } = req.params;
  const { message, moveNumber } = req.body;

  if (typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'Invalid message' });
    return;
  }

  const seatResult = await pool.query(
    `SELECT user1_id, user2_id FROM rooms WHERE id = $1`,
    [id]
  );
  if (seatResult.rows.length === 0) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  const { user1_id, user2_id } = seatResult.rows[0];
  const authUserId = Number(req.user.id);
  const playerIndex =
    user1_id && Number(user1_id) === authUserId ? 1 :
    user2_id && Number(user2_id) === authUserId ? 2 : null;
  if (!playerIndex) {
    res.status(403).json({ error: 'Только участники игры могут писать в чат' });
    return;
  }

  const cleanMessage = String(message).trim().slice(0, 500);

  const result = await pool.query(
    `INSERT INTO chat_messages (room_id, player_index, message, move_number)
     VALUES ($1, $2, $3, $4)
     RETURNING id, created_at`,
    [id, playerIndex, cleanMessage, moveNumber]
  );

  res.json({
    id: result.rows[0].id,
    playerIndex,
    message: cleanMessage,
    moveNumber,
    createdAt: result.rows[0].created_at.getTime(),
  });
});

// Cancel game (annul) — unilateral, only before move 3, no rating change
router.post('/:id/cancel', authRequired, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  const roomResult = await pool.query(
    'SELECT user1_id, user2_id, winner, state_json FROM rooms WHERE id = $1',
    [id]
  );
  if (roomResult.rows.length === 0) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const room = roomResult.rows[0];

  if (Number(room.user1_id) !== Number(userId) && Number(room.user2_id) !== Number(userId)) {
    res.status(403).json({ error: 'Not a player in this room' });
    return;
  }

  if (room.winner !== null) {
    res.status(400).json({ error: 'Game already finished' });
    return;
  }

  let stateData;
  try {
    stateData = JSON.parse(room.state_json);
  } catch {
    res.status(500).json({ error: 'Invalid state' });
    return;
  }

  if ((stateData.moveNumber ?? 0) > 2) {
    res.status(400).json({ error: 'Too many moves to cancel' });
    return;
  }

  // Mark as cancelled: winner = 0 (no winner), win_type = 'cancelled'
  // Update state_json to reflect winner = 'cancelled'
  stateData.winner = 'cancelled';
  const updatedStateJson = JSON.stringify(stateData);

  await pool.query(
    `UPDATE rooms SET winner = 0, win_type = 'cancelled', seat_password_hash = NULL, state_json = $2, updated_at = NOW() WHERE id = $1`,
    [id, updatedStateJson]
  );

  res.json({ ok: true });
});

// Delete room (and any linked saved game so it doesn't linger in "current games").
// Auth required: only a seated user may delete, and only when the game has not
// actually started — i.e. one seat is still empty, OR the game is already
// finished. In-progress games must use /:id/cancel or finish naturally.
router.delete('/:id', authRequired, async (req, res) => {
  const { id } = req.params;
  const authUserId = Number(req.user.id);

  const roomResult = await pool.query(
    'SELECT user1_id, user2_id, winner FROM rooms WHERE id = $1',
    [id]
  );
  if (roomResult.rows.length === 0) {
    res.json({ ok: true }); // idempotent — already gone
    return;
  }
  const { user1_id, user2_id, winner } = roomResult.rows[0];

  const isParticipant =
    (user1_id && Number(user1_id) === authUserId) ||
    (user2_id && Number(user2_id) === authUserId);
  if (!isParticipant) {
    res.status(403).json({ error: 'Только участники могут удалить комнату' });
    return;
  }

  const opponentJoined = user1_id != null && user2_id != null;
  const gameFinished = winner != null;
  if (opponentJoined && !gameFinished) {
    res.status(400).json({ error: 'Игра уже идёт — используйте отмену или сдачу' });
    return;
  }

  try {
    await pool.query('DELETE FROM rooms WHERE id = $1', [id]);
    await pool.query('DELETE FROM games WHERE id = $1', [String(id)]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete room error:', err);
    res.status(500).json({ error: 'Failed to delete room' });
  }
});

// ==================== Conditional pre-moves ====================
// Conditional pre-moves are stored per player as a TREE (see
// server/utils/premoveTree.js). Only the player who owns a slot can read/write
// their own pre-moves — the opponent's tree is never exposed (it would leak
// their plan).

// GET the authenticated user's own pre-move tree (+ any pending notice).
// Shaped as { player1, player2 } but only the caller's own side is populated.
router.get('/:id/premoves', authRequired, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    const result = await pool.query(
      'SELECT user1_id, user2_id, premoves_json FROM rooms WHERE id = $1',
      [id]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    const room = result.rows[0];
    const myPlayer =
      Number(room.user1_id) === Number(userId) ? 1 :
      Number(room.user2_id) === Number(userId) ? 2 : null;

    if (!myPlayer) {
      res.status(403).json({ error: 'Not a player in this room' });
      return;
    }

    const all = parsePremoves(room.premoves_json);
    const side = myPlayer === 1 ? 'player1' : 'player2';
    res.json({
      player1: myPlayer === 1 ? all.player1 : null,
      player2: myPlayer === 2 ? all.player2 : null,
      notice: all.notices ? (all.notices[side] || null) : null,
    });
  } catch (err) {
    console.error('Get premoves error:', err);
    res.status(500).json({ error: 'Failed to get premoves' });
  }
});

// PUT the authenticated user's own pre-move tree (replaces it entirely).
// Body: { tree: PreMoveTree | null }. Saving also clears any stale notice.
router.put('/:id/premoves', authRequired, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const { tree } = req.body;

  if (tree !== null && (typeof tree !== 'object' || !Array.isArray(tree.children))) {
    res.status(400).json({ error: 'tree must be a PreMoveTree or null' });
    return;
  }

  const result = await pool.query(
    'SELECT user1_id, user2_id, premoves_json FROM rooms WHERE id = $1',
    [id]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const room = result.rows[0];
  const myPlayer =
    Number(room.user1_id) === Number(userId) ? 1 :
    Number(room.user2_id) === Number(userId) ? 2 : null;

  if (!myPlayer) {
    res.status(403).json({ error: 'Not a player in this room' });
    return;
  }

  try {
    const all = parsePremoves(room.premoves_json);
    const side = myPlayer === 1 ? 'player1' : 'player2';
    all[side] = tree;
    clearNotice(all, side);

    await pool.query(
      'UPDATE rooms SET premoves_json = $2 WHERE id = $1',
      [id, JSON.stringify(all)]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Put premoves error:', err);
    res.status(500).json({ error: 'Failed to save premoves' });
  }
});

// Give the opponent more time on their clock. Always a gift in the opponent's
// favour (you can never add to your own clock), so it's allowed in rated games
// too and never touches ratings. Only valid for ongoing timed games.
router.post('/:id/add-time', addTimeLimiter, authRequired, async (req, res) => {
  const { id } = req.params;

  const roomRes = await pool.query(
    `SELECT winner, user1_id, user2_id, time_control_base_ms, time_control_increment_ms
     FROM rooms WHERE id = $1`,
    [id]
  );
  if (roomRes.rows.length === 0) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  const room = roomRes.rows[0];

  if (room.winner !== null) {
    res.status(400).json({ error: 'Игра уже завершена' });
    return;
  }

  const isTimed =
    room.time_control_base_ms != null && room.time_control_increment_ms != null;
  if (!isTimed) {
    res.status(400).json({ error: 'В этой партии нет контроля времени' });
    return;
  }

  // Derive the caller's seat from the authenticated user — never trust the body.
  const authUserId = Number(req.user.id);
  let playerIndex = null;
  if (room.user1_id && Number(room.user1_id) === authUserId) playerIndex = 1;
  else if (room.user2_id && Number(room.user2_id) === authUserId) playerIndex = 2;
  if (!playerIndex) {
    res.status(403).json({ error: 'Вы не участник партии' });
    return;
  }

  // Time is only ever added to the opponent's clock.
  const opponentPlayer = playerIndex === 1 ? 2 : 1;
  const incrementMs = Number(room.time_control_increment_ms);
  const deltaMs = incrementMs === -1 ? ADD_TIME_CORRESPONDENCE_MS : ADD_TIME_BLITZ_MS;
  const baseMs = Number(room.time_control_base_ms);
  // Column name is derived from a server-side ternary, not user input.
  const col = opponentPlayer === 1 ? 'clock_p1_ms' : 'clock_p2_ms';

  // `AND winner IS NULL` keeps this from racing the lazy flag-fall detection:
  // if the opponent already timed out and the row was finalized, this no-ops;
  // if this lands first, the remaining time goes positive and no timeout fires.
  // COALESCE handles the pre-first-move case where the clock column is still null.
  const upd = await pool.query(
    `UPDATE rooms
       SET ${col} = COALESCE(${col}, $2) + $3, updated_at = NOW()
     WHERE id = $1 AND winner IS NULL
     RETURNING clock_p1_ms, clock_p2_ms`,
    [id, baseMs, deltaMs]
  );
  if (upd.rows.length === 0) {
    res.status(400).json({ error: 'Игра уже завершена' });
    return;
  }

  // Let the opponent know (especially useful in correspondence when they're offline).
  const opponentId = opponentPlayer === 1 ? room.user1_id : room.user2_id;
  if (opponentId) {
    sendPushToUser(opponentId, {
      type: 'time_added',
      title: 'Zertz',
      body: 'Соперник добавил вам время',
      roomId: id,
    });
  }

  res.json({
    ok: true,
    opponentPlayer,
    deltaMs,
    clockP1Ms: upd.rows[0].clock_p1_ms,
    clockP2Ms: upd.rows[0].clock_p2_ms,
  });
});

export default router;
