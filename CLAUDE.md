# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What is this project

Browser implementation of the ZERTZ board game (abstract strategy, GIPF Project). Supports local hot-seat, online multiplayer, lobby, arena tournaments, and bot modes. PWA-ready. The UI offers Novice (`safe-random`), Amateur (`greedy`), Strong (`fast-strong`), and bot-vs-bot viewing.

## Commands

```bash
# Development (run both concurrently in separate terminals)
npm run dev          # Vite dev server on port 5173 (proxies /api → localhost:5050)
npm run dev:server   # Express backend on port 5050

# Production build
npm run build        # tsc + vite build → dist/

# Start production server
npm start            # node server/server.js (serves dist/ as static files)

# Tests
npm run test         # Vitest (unit tests)
npm run test:watch   # Vitest in watch mode

# Local DB via Docker
docker compose up -d db   # postgres on 5432 (db service only — see note below)
```

`docker-compose.yml` defines **two** services: `db` (postgres) and `web` (the full app image). For local development run only `db` in Docker, plus `npm run dev` (Vite) + `npm run dev:server` (Express on 5050); the `web` image is for production and, if left running locally, squats port 5050 with a possibly-stale build. The Vite dev proxy forwards `/api` → `127.0.0.1:5050`.

**Deployment: Docker Compose on a VDS.** Production now runs `docker compose up -d` (both `web` + `db`) on a self-hosted VDS — no longer Railway. Containers default to UTC (no `TZ` set), which the clock logic relies on (see the timestamp convention below). The `railway:*` package scripts are legacy.

- The December 2026 production install uses Caddy and a host-specific Compose file with a prebuilt image. Check actual container labels and mounts before deploying. The host-mounted server entrypoint includes a local proxy setting. Preserve it when updating the upstream code. See DEPLOY.md and private host notes. Never package server secrets or certificates into the image.
- Keep the database private. Take a verified fresh backup before schema changes. Check the deployed app version, public article, profile API and once-only release card after a web-only rollout.
- Release numbers live in src/version.ts, package.json, both root records in package-lock.json and WhatsNewModal.tsx. Prepare the matching trilingual blog post before starting the new web image.

Environment: copy `.env.example` → `.env`, set `JWT_SECRET`. Backend connects to Postgres via `DATABASE_URL` or individual `PG*` env vars.

Vitest discovers tests under `src/`, `shared/`, and `server/` (see `vitest.config.ts`): game rules, notation, replay parity, bots, animations, analysis, and server helpers. Playwright is installed; there is no dedicated e2e suite.

## Architecture overview

### Frontend (`src/`)

**Game engine** (`src/game/`) — pure TypeScript, no React deps:
- `types.ts` — all core types (`GameState`, `Ring`, `Move`, `GameNode`, win conditions, reserves)
- `Board.ts` — hex board geometry: axial coordinates (q,r), neighbor lookup, free-ring detection, isolation detection, SVG pixel conversion
- `GameEngine.ts` — state machine: `placeMarble` → `removeRing` → `executeCapture` → win check; handles mandatory captures and isolation auto-capture
- `GameEngine.test.ts` — Vitest unit tests for the engine

**AI** (`src/ai/`) — bot opponent, runs in a Web Worker. Following the Quantum Battle approach (`docs/BOT_LESSONS_FROM_QUANTUM.md`): paired-opening matches, a flat rules engine, and time-budgeted alpha-beta search. Tune on the **48** board.
- `minimax.ts` — legacy full-width minimax, retained as the `minimax-easy` comparison bot; not the implementation of the site's Amateur level
- `fast/board.ts`, `state.ts`, `rules.ts` — typed-array geometry, state and rules, checked against the production engine by `fast/parity.test.ts`
- `fast/moves.ts`, `eval.ts`, `search.ts`, `bridge.ts` — packed moves, ranked candidates with explicit forcing/isolation turns, iterative-deepening alpha-beta with capture extensions and a transposition table, and conversion back to `BotMove`; `fast/search.test.ts` covers tactics and legality
- `evaluate.ts` — the legacy bot's position evaluation heuristic; the fast search uses `fast/eval.ts`
- `worker.ts` — Web Worker wrapper (keeps UI responsive during search)
- `apply.ts` — `BotMove`, `applyBotMove` (the UI's own move path), `generateAllMoves` (every legal move; the removable set is computed once — placing on R only takes R out of it), `moveKey`/`moveFromKey`
- `bots.ts` / `botSpec.ts` — the `Bot` interface and bots as spec strings: `random`, `safe-random`, `minimax-easy`, `greedy` (1 ply + capture quiescence), `fast-strong` (1200 ms search; also `fast-easy`, `fast-medium`, `fast-hard`, `fast-<N>ms`, and numeric option overrides)
- `arena.ts` — match runner: book openings, colours swapped within each opening pair, each bot its OWN random stream (keyed by bot, not seat — else a bot vs itself replays one game), Elo by games and by pairs (the honest one), `noMarbles` reported apart
- `openings.ts` + `positions/book{37,48,61}.ts` — level openings (nothing captured, nothing capturable), stored as MOVES, not ZIP (a ZIP re-anchors on read)
- `record.ts` — a bot game as a tree + ZEN
- `levels.ts` — what the site offers: `PLAY_LEVELS` (Novice = `safe-random`, Amateur = `greedy`, Strong = `fast-strong`), `WATCH_BOTS` for bot vs bot, speeds. `worker.ts` takes a bot spec, so a site game is played by exactly the measured bot.

**Bot modes on the site** (`BotGameModal`, `gameStore`): `bots: {player1, player2}` holds a spec per side (null = a person); "Me vs bot" and "Bot vs bot" (paced by `botDelayMs`, pause/resume, browsing pauses it, rematch swaps colours/bots). A worker answer is dropped if the position moved on meanwhile. Undo against a bot takes back the bot's answer too. Every finished bot game goes to `POST /api/bot-games` → table `bot_games` (ZEN + specs + result; `server/utils/botGames.js` validates). `server/scripts/exportBotGames.js` prints them as arena-style JSONL; the server's nightly backup writes `~/zertz-backups/site-bot-games.jsonl`, and the author's PC pulls it into `Desktop\zertz-matches` next to the stand's recorded matches (`match.ts --record` writes there by default).

Scripts (`npx vite-node scripts/<name>.ts -- …`): `match.ts` (`--a --b --games --board=48 --jobs=4 --record --out`; never more jobs than the 4 physical cores), `book.ts` (rebuild a book), `nodes.ts` (depth, nodes and speed on one book position), `gamestats.ts` (what recorded matches say about the rules).

**Current Strong baseline (2026-12-21).** `fast-strong` searches every legal root move with a 1200 ms budget. It beat `greedy` 10–6 in the first 16-game paired-opening sample on the 48 board (+89 Elo by games, still a wide pair-level interval). Full root generation beat the narrower root 7–1 over eight games; `fast-hard` (2500 ms) drew `fast-strong` 4–4 and stays a diagnostic level. Exact options, measurements, and verification commands live in `docs/BOT_LESSONS_FROM_QUANTUM.md`.

**State management** (`src/store/`) — Zustand:
- `gameStore.ts` — local game (IndexedDB persistence, game tree navigation, undo)
- `roomStore.ts` — online game (polls backend, syncs state/tree, manages clocks and chat)
- `authStore.ts` — JWT session (stored in localStorage)
- `uiStore.ts` — screen routing (`'menu' | 'game' | 'rules'`) and modal visibility
- `lobbyStore.ts` — lobby slots (polls `/api/lobby` every 5s, create/join/cancel slot)
- `tournamentStore.ts` — arena tournaments (list + detail polling, create/join/pause/resume, edit/delete, recurring schedules)

**DB/API layer** (`src/db/`):
- `apiClient.ts` — base fetch helpers + `serializeState`/`deserializeState` + `serializeTree`/`deserializeTree` (GameState ↔ JSON for API calls)
- `*Api.ts` files — thin wrappers around each backend route group
- `indexedDB.ts` + `gamesStorage.ts` — local game persistence

**Utilities** (`src/utils/`):
- `moveActions.ts` — shared move action helpers (used by gameStore and roomStore)
- `sounds.ts` — sound effect playback
- `country.ts` — country/locale utilities

**Other frontend files**:
- `pushNotifications.ts` — Web Push subscription management (client side)
- `version.ts` — app version constant
- `sw.js` — service worker (PWA caching)

**News / blog** (`src/blog/`, `src/components/Blog/`, `blog/`):
- Posts live as Markdown files in `blog/*.md` at project root. Frontmatter is YAML-lite (slug, date, tags, version, title.{ru,en,eo}, pinned, announce, cover); body is split into per-locale sections by `# ru` / `# en` / `# eo` headings.
- `src/blog/parse.ts` parses one file; `loader.ts` uses Vite `import.meta.glob('/blog/*.md', { query: '?raw', eager: true })` to bundle every post at build time. No runtime fetch.
- UI is reached via the top-level **NEWS** nav button (route `/news`, post detail `/news/:slug`). Labels in `src/locales/*.ts` use `t.blog` (= "News" / "Новости" / "Novaĵoj"); the URL deliberately matches the label, the on-disk folder is named `blog/` for historical reasons.
- Rendering uses `react-markdown` + Tailwind Typography (`prose` classes).
- WhatsNewModal still keeps its own TS array for legacy changelog auto-show on version bump — not migrated to MD yet.

**Localization** (`src/locales/`) — TypeScript objects, three languages: `ru`, `en`, `eo`. The active language lives in `uiStore` (`localStorage['zertz_language']`). With nothing stored, `src/utils/detectLanguage.ts` guesses: `ru` for Russia/CIS browser languages (`ru`, `be`, `kk`, `ky`, `uz`, `tg`, `tk`, `hy`, `az`, …) with a timezone fallback for en-locale browsers physically in the region, `en` otherwise. **`uk` is deliberately excluded** from both lists. A guess is NOT persisted — only an explicit `setLanguage`/`cycleLanguage` writes the key — so the user's own choice always wins afterwards. Esperanto is never auto-selected. `<html lang>` is kept in sync by `applyHtmlLang`.

**Branding assets live in `public/`, all generated from `logo.jpg` at the repo root**: `favicon.ico` (PNG-in-ICO, 16+32), `favicon-{16,32}x{16,32}.png`, `apple-touch-icon-180x180.png`, `pwa-{192,512}.png` (also the OG/Twitter preview image) and `logo.png` (256px, the main-menu header). Regenerate them all together if the logo changes — the old gradient `icon.svg` is no longer referenced.

### Profiles and seasonal UI (0.22.0)

- Both profile modals use ProfileAchievements and Collection. See docs/ACHIEVEMENTS.md for the 42 medals, 20 titles, 40 core counter, public reads, private preference writes, clock zone, history backfill and cache. The Vite-only achievements-preview.html is a sample gallery.
- ThemeProvider resolves automatic local calendar seasons and separate effect preferences. src/themes/README.md documents the theme registry. Seasonal presentation never gates a medal.
- OnlineChallengeModal and PlayerProfileModal default to a random seat. PositionEditorModal also accepts onApply for an untitled challenge with a cloned position. A room password protects only joining as a player. The public lobby and spectator views remain available. Only the bcrypt hash belongs in rooms.seat_password_hash.

### Shared (`shared/`)

Plain-JS ESM modules consumed by **both** the Vite client and the Node server. Used for code that must produce byte-identical output on both sides (the opening-explorer pipeline depends on this).

- `shared/explorer/` — opening-explorer canonicalization & indexing:
  - `axial.js` — hex coordinate transforms (12 D6 symmetries), per-board valid-symmetry detection, inverse table.
  - `replay.js` — minimal ZERTZ state-replay engine. **Mirror of `src/game/GameEngine.ts`** for the subset needed to compute boundary positions (placeMarble, removeRing+isolation, executeCapture, applyMove). Doesn't validate moves — trusts game-tree data.
  - `canonicalize.js` — picks a canonical state representative across all valid symmetries; canonicalizes & decanonicalizes moves so equivalent (state, move) pairs collapse to the same hash.
  - `hash.js` — 64-bit FNV-1a hash, returned as 16-char hex (works in Node and browser, no `node:crypto`).
  - `indexer.js` — walks a game tree's main line, yields `{positionHash, ply, move, moveNotation}` per node.
  - `*.test.js` / `parity.test.ts` — guards against drift between TS engine and JS replay; `parity.test.ts` runs the same Move sequences through both engines and asserts state equality.
  - `*.d.ts` — ambient declarations so TypeScript clients can import without `allowJs`.

If you change `src/game/GameEngine.ts`, mirror the change into `shared/explorer/replay.js`. The parity test will catch divergence.

### Backend (`server/`)

Express app with JWT auth middleware. All routes under `/api`, static `dist/` served with SPA fallback.

| Route prefix | File | Purpose |
|---|---|---|
| `/api/auth` | `routes/auth.js` | Register, login, magic-link passwordless auth, profile |
| `/api/rooms` | `routes/rooms.js` | Room CRUD, state sync, Glicko-2 rating update on finish, `POST /:id/add-time` (gift time to opponent's clock) |
| `/api/matchmake` | `routes/matchmaking.js` | In-memory queue, adaptive rating tolerance |
| `/api/challenges` | `routes/challenges.js` | Game invitations |
| `/api/players` | `routes/players.js` | Profiles, leaderboard, follows and GET/PUT /:id/achievements via routes/achievements.js |
| `/api/games` | `routes/games.js` | Game history |
| `/api/global-chat` | `routes/chat.js` | Global chat |
| `/api/push` | `routes/push.js` | Web Push subscriptions (VAPID) |
| `/api/lobby` | `routes/lobby.js` | Public lobby slots (create/join/cancel, 10-min TTL) |
| `/api/explorer` | `routes/explorer.js` | Opening-explorer position lookup (aggregates + per-game refs) |
| `/api/studies` | `routes/studies.js` | Studies (Lichess-style lessons): Notion-like hierarchy CRUD, public list, per-`:owner/:slug` fetch, per-author visible tree (`GET /tree/:owner`, guests included), move/reorder, deep clone |
| `/api/tournaments` | `routes/tournaments.js` | Arena tournaments: create (one-off / recurring `/schedules`), list, detail+standings (`GET /:id`), join/pause/resume, edit/delete, per-tournament games (`GET /:id/games`). See the Arena convention below + `docs/ARENA_TOURNAMENTS.md`. |
| `/api/bot-games` | `routes/botGames.js` | Finished games with a bot (human vs bot, bot vs bot) reported by the client — write-only corpus for the bot's tools |

`server/db.js` owns the PostgreSQL pool and creates all tables on startup (idempotent). Tables include `position_moves` (per-position move aggregates) and `position_games` (per-game references; see `shared/explorer/`), plus the arena tables `tournaments`, `tournament_players`, `tournament_games`, `tournament_schedules`.

`server/explorer.js` indexes a finished room into both tables when the rooms route sets a winner; idempotent via `rooms.explorer_indexed_at`. One-shot backfill: `node server/scripts/backfillExplorer.js`.

`server/arenaEngine.js` — the **arena tournament engine**: a single `setInterval` (~4s) started in `server.js` `startServer()`. **This is the only server-side background timer in the codebase** (everything else is request-driven / read-time). Each tick it materializes recurring schedules, transitions tournament windows (scheduled→active→finished), reconciles finished games into scores, and auto-pairs free players into new rooms. Safe as a single in-process loop only because deployment is single-instance Docker Compose; all state lives in the DB so it survives restarts.

`server/utils/`:
- `glicko2.js` — standalone Glicko-2 rating implementation
- `mailer.js` — email sending (used for magic link auth)
- `pushNotifications.js` — server-side Web Push delivery
- `arena.js` — PURE arena helpers (pairing, scoring, next-occurrence) with unit tests (`arena.test.js`); consumed by `arenaEngine.js`
- `pgTime.js` — `pgUtc(ms)`: format epoch-ms as a bare UTC timestamp string for `timestamp` columns

`server/scripts/`:
- `backfillExplorer.js` — one-shot indexer for finished games into `position_moves` / `position_games`
- `abortUnstartedGames.js` — one-shot re-scoring of games lost on time before a first move (pre-abort-rule history) as `aborted`: Lichess-style rating refund from the room's own stamps (`utils/abortUnstarted.js`, pure + tested), explorer de-index, `games` copy. Dry run by default; `--apply` is one transaction that first copies touched rows into `bak_abort_<stamp>_*` tables. Arena games are exempt. A full Glicko replay of the history was tried and rejected: rooms get deleted and `updated_at` is not the order ratings were applied in, so the replay cannot even reproduce today's ratings.
- `announceBlog.js` — pushes blog posts into global chat as system messages from the username **"Zertz System"** (`user_id = NULL`, body `[BLOG_POST]<slug>|<title>`). Idempotent via the `blog_announced` table (slug PK). Run as `npm run blog:announce`; flags: `--slug=X` (force one post), `--dry-run`, `--list`. The `tryRenderSystemBody()` helper in `src/components/UI/SystemMessageCard.tsx` recognises the `[BLOG_POST]...` body and renders a clickable amber card linking to `/news/<slug>`.

### Conventions worth remembering

**Rated by default.** All paths that create a multiplayer room (`/api/rooms`, `/api/challenges`, `OnlineChallengeModal`, `PlayerProfileModal`'s invite, lobby slots, matchmaking) default to `rated = true`. Unrated is an explicit opt-out for experiments/training. The profile stats block (`games`, `wins`, `losses`, `winrate`, `bestStreak`) is sourced from `users.wins`/`users.losses` and reflects **rated games only** — the UI labels it «Rated stats» / «Рейтинговая статистика». The full history list (`PlayerGamesModal`, `LoadGameModal`) shows all games with a `rated`/`unrated` badge per row.

**`state.moveNumber` starts at 1.** The initial `GameState` has `moveNumber: 1`; it increments after every move. So after N completed moves, `moveNumber === N + 1`. Code that *counts* moves for display should subtract 1; code that uses the parity to determine whose turn it is should use `moveNumber` as-is. This is the recurring off-by-one trap.

**Match screens.** GameScreen and RoomScreen use UI/MatchLayout.tsx and match.css. Compact controls keep clocks and reserve near the board, with expandable history and navigation. The desktop sidebar groups moves, chat, game details and the conditional PlanPanel. HexBoard fades completed capture paths in all modes, including studies. Keep partial chains visible.

**Conditional pre-moves are a TREE rooted at the live position (correspondence games only).** Model in `src/game/types.ts` (`PreMoveNode` with `children`, `PreMoveTree`, `PreMovesByPlayer`, `PreMoveNotice`). Invariant: opponent-move nodes may have many children (branch per opponent reply); my-move nodes have exactly one (from one position I play one move). The plan is built in **analysis mode** — you play variations on the board (they become branches in the analysis game tree), then **"Enable plan"** (`roomStore.armAnalysisSubtree` → `premovesActions.analysisSubtreeToTree`) snapshots the analysis subtree **rooted at the current live position** into `premoves_json`. Because the root is the live position (computed via `mainLineNodeAtDepth`/`nodeDepth`), already-played moves drop out of the plan automatically. If my own move leads the plan, arming plays it live first (reusing the interactive handlers) then arms the rest. Server auto-fires on the opponent's real move: `server/utils/premoveTree.js` `selectPremoveResponse` picks the branch, `server/utils/verifyState.js` `computePremoveResponse` validates + applies it server-authoritatively (never trusts client state), then the tree shifts down (played branch becomes root, off-track siblings pruned) with a client-facing `notice` (fired/pruned toast). Legacy flat-array `premoves_json` is migrated on read (`premoveTree.parsePremoves`). The top move-history strip (`OnlineMoveHistory`) shows only the **linear current line** — all branching lives in the Plan-tab vertical tree (`RoomScreen`, navigable, `deleteAnalysisBranch` to prune). If you touch the auto-fire/selection logic, keep `server/utils/premoveTree.test.js` green.

**All `TIMESTAMP` columns are UTC; `server/db.js` forces node-postgres to parse them as UTC.** The tables use `timestamp without time zone`, every write uses SQL `NOW()`, and the DB session runs in UTC. By default node-postgres parses a bare timestamp in the **Node process's local timezone**, so on a non-UTC host `new Date(row.clock_running_since).getTime()` is off by the UTC offset — which made timed games instantly flag-fall on a dev machine at UTC+3. `server/db.js` sets `types.setTypeParser(1114, …)` to read these as UTC. Never compare a raw pg timestamp against `Date.now()` without that in place; prod containers run UTC so it was previously masked. Clock math lives in `server/routes/rooms.js` (read-time flag-fall in `GET /:id`, per-move deduction in `PUT /:id/state`).

**Timed games start Lichess-style: no clock until both first moves, else abort.** `PUT /api/rooms/:id/join` (both seats filled) sets `rooms.first_move_deadline` (30 s; correspondence = its full per-move budget) instead of starting the clock. White's first move re-arms the deadline for Black; Black's first move clears it and sets `clock_running_since` (`PUT /:id/state`). A missed deadline is applied lazily on read/move (`abortIfFirstMoveExpired` in `rooms.js`): `winner = 0`, `win_type = 'aborted'`, `state_json.winner = 'cancelled'`, no Glicko/explorer. **Arena rooms are exempt** (they set `clock_running_since` at creation, so an AFK player still flags and gets auto-paused). Write timestamps with `pgUtc()` — a JS `Date` param is serialized in the host's local timezone. Time-control labels everywhere go through `src/utils/timeControl.ts`.

**Captures are entered jump by jump; the tree still stores one node per chain.** `useCaptureSteps` (`src/components/Board/`) keeps the half-built path component-local, bound to the store's `availableCaptureChains` array (any store reset drops it); pure logic in `src/utils/captureSteps.ts`; `HexBoard capturePath` renders the in-between position via `applyCaptureSteps`. Move lists step through a chain's jumps via `src/store/captureStepView.ts` (keyed by node **id** — online polling re-creates node objects).

**Board extras live in `HexBoard`**: `lastMove` highlight, move animations (`boardAnimation.ts` diffs consecutive positions; only a single forward step animates; off in `preview`/`editable` and under `prefers-reduced-motion`), and ephemeral right-click arrows when `drawable` is set without `onShapeDraw` (studies pass `onShapeDraw` and persist shapes in the tree).

**Releases announce themselves.** On start, `server/announceUpdate.js` posts once per `APP_VERSION` (`src/version.ts`) into global chat — the `[BLOG_POST]` card of the post whose frontmatter has that `version`, else a generic `[APP_UPDATE]<version>` card → `/news`. Tracked in `app_versions_announced`; `ANNOUNCE_UPDATES=0` disables it (dev). So: write the blog post BEFORE deploying a version bump.

**Top-level `ErrorBoundary` (`src/components/UI/ErrorBoundary.tsx`).** Wraps the router in `App.tsx` so a render-time throw shows a recoverable fallback (with the stack in a `<details>`) instead of a blank white screen. Note it only catches render/lifecycle errors, not event-handler errors.

**Board previews reuse `HexBoard` in `preview` mode.** `MiniGamePreview` renders `<HexBoard state=… preview />` — a static, non-interactive fit-to-container variant (no zoom/pan, tighter padding). Gradient ids in `HexRing` are prefixed with a per-`HexBoard` `useId()` so multiple boards on one page (e.g. the menu's current-games grid) don't collide on duplicate `url(#…)` refs and render transparent. The desktop main-menu center shows current games as a wrapping grid of these previews (your-turn games first, green border), inside the same card as the Rooms/Ladder panel.

**Studies (Lichess-style lessons) live under `src/components/Studies/` + `src/store/studyStore.ts`.** Route `/studies` and `/studies/:owner/:slug` (`App.tsx`), reached from the **Learning** menu. Data model is one `studies` table (`server/db.js`) where **every row is both content AND a Notion-like nestable node** (`parent_id`, fractional `sort`); `setup_json` is the starting `GameState`, `tree_json` is a `GameNode` tree (with an optional `comment` on nodes), plus `root_comment`/`meta_json`/`is_public`. `slug` is a user-editable, per-owner-unique, transliterated handle (`server/utils/slug.js`). The board interaction **reuses the pure `analysisActions` helpers** (placement/ring-removal/capture) — reader moves branch into a LOCAL working tree and are never persisted; the author's edits **autosave** (debounced, owner-only, skipped mid-`ringRemoval`) via `studyStore.saveStudyTree` → `PUT /:id`. Position reconstruction uses `studyStateAtNode` (replays from `setup_json`, NOT `createInitialState`, then `normalizePhase`) — so a study may start from a custom position. The arbitrary-position editor (`PositionEditorModal`) conserves the marble supply (6/8/10) by construction and uses `HexBoard editable` (removed rings render as clickable ghost slots). `SaveToStudy` (mounted in `RoomScreen`) turns any live/analysis position into a new study. **The chapter sidebar has two modes.** `GET /api/studies/tree` (auth) feeds the author's own editable hierarchy; `GET /api/studies/tree/:owner` (`optionalAuth`, **guests included**) feeds the read-only table of contents shown whenever the URL owner ≠ the signed-in user — it returns only public nodes (everything if the viewer IS the owner) and **lifts a public child of a private parent to the root** so it can't dangle. `StudySidebar` takes `nodes`/`readOnly`/`heading`; read-only hides create/rename/delete/drag. Folding is stored INVERTED as `studyStore.collapsed` (a set of collapsed ids) so new nodes and first-time visitors start expanded, persisted in `localStorage['zertz_study_collapsed']`; a collapse/expand-all button lives in the sidebar header, and the branch to the open chapter auto-expands. **Board annotations** (Lichess-style right-click arrows/circles) live on `GameNode.shapes?: Shape[]` (`{orig,dest?,brush}`; 4 colors via Shift/Alt/Ctrl); `HexBoard`'s `drawable`/`shapes`/`onShapeDraw` props handle rendering + right-drag drawing with a live preview (cursor→SVG coords via `getScreenCTM().inverse()`), studies+desktop only. If you touch the interaction, note it is the SAME code path as online analysis. **Move glyphs** (`!`, `?`, `!!`, `??`, `!?`, `?!`) live on `GameNode.glyph` (`src/game/glyphs.ts`), emitted in ZEN glued to the move (`Wd4!?`) and also parsed from PGN `$1…$6`. **Variation edits** (make main line / move up / truncate) are pure helpers in `gameTreeUtils.ts`. **Deep link to a move**: `#m=<nodeId>` on a study URL; the viewer keeps the hash in sync while navigating (node ids survive serialization, so "Save to study" from a room can open on the current move). All study creation goes through one chooser (`NewStudyModal`: blank board of any size / position editor / ZEN-ZIP import). Full build history: `docs/STUDIES_PLAN.md`.

**Arena tournaments live under `src/components/Tournaments/` + `src/store/tournamentStore.ts` + `server/{routes/tournaments.js, arenaEngine.js, utils/arena.js}`.** Routes `/tournaments` (list+create) and `/tournaments/:id` (detail: standings, live/finished games, owner controls), reached from the top-level **Tournaments** nav. Lichess-style Arena: a time-boxed event; the background engine (`arenaEngine.js`, the codebase's only `setInterval`) continuously auto-pairs free players into rated **blitz 5+5** games, re-pairs on finish, and ranks by points. **Pairing + scoring are PURE functions in `server/utils/arena.js`** (`buildPairings`, `applyGameResult`, `nextOccurrence`) — the only real unit coverage (`arena.test.js`); keep them pure. Scoring: win=2, loss=0, **streak ×2 when streak≥2 ("on fire")**, **berserk +1** (halve your own clock before your first move; `POST /api/rooms/:id/berserk`). Non-obvious gotchas: (1) arena rooms set **`clock_running_since = NOW()` at creation** so clocks tick immediately — an AFK paired player flags without moving and the engine auto-pauses them. (2) **Recurring** tournaments (`tournament_schedules` + `schedule_id`/`reminder_sent` on `tournaments`) store recurrence as a **UTC weekday+minute-of-day derived from the creator's first-run instant** (DST-free); `materializeSchedules()` keeps one upcoming instance and `last_start_at` makes deleting an instance SKIP that occurrence. (3) **Resigning works on any turn** — `PUT /api/rooms/:id/state` lets `winType==='surrender'` bypass the turn check + clock deduction. (4) **Browse-while-playing**: `/tournaments/:id` auto-opens your game ONLY on a NEW pairing (tracked in `localStorage['zertz_arena_entered:<tid>']`); RoomScreen has a header "back to arena" link during live play. (5) **Games on the page**: `GET /api/tournaments/:id/games` → `{live:[…w/ stateJson], finished:[…result only]}`; live render as mini boards (`TournamentLiveGames.tsx`, `deserializeState`+`<HexBoard state preview/>`, click→`/room/:id?watch=1`), finished as clickable result markers inside each standings row + a desktop lazy hover-preview. Full design: `docs/ARENA_TOURNAMENTS.md`.

### Game rules summary (for engine work)

**Turn phases:** `placement` → `ringRemoval` → `capture` → back to `placement`

- **Mandatory captures**: if any capture exists, player must capture (no placement allowed)
- **Free ring**: empty ring with ≥2 adjacent free edges — eligible for removal
- **Isolation auto-capture**: after a ring removal, **every** fully-occupied isolated group is captured by the removing player (play continues on whichever group still has an empty ring). This includes the case where the split leaves *all* remaining marbles in one filled group — those are captured and can trigger the win. **The same check runs when a placement leaves no ring removable** (`skipRingRemoval` returns the claimed colours, like `removeRing`): filling the last vacant ring of an already isolated group claims it (official rules). Mirrored in `shared/explorer/replay.js` (`handleIsolation`, also on the no-removal branch).
- **Win**: 4 white, 5 gray, 6 black, OR 3 of each color in captures — OR **the full board** (win type `fullBoard`): if the last vacant ring of the whole board is filled, the mover claims everything and wins even without a goal ("it is the one who makes the last move who wins"). Detected as "no ring left in play" in `checkWinCondition` / server `naturalWinner`. Before this fix such games hung with no legal move.

**Board sizes** (axial hex, flat-top): 37 rings (7 rows), 48 rings (8 rows), 61 rings (9 rows). Coordinates precomputed in `Board.ts`.

**Move notation**: `W b3` (placement), `Wb3 -c4` (placement + ring removal), `Wa4×c4×e5 +wg` (capture chain: marble color + start × each landing, suffix +colors of captured marbles). Column letters a–g left to right (by axial q), row numbers count from 1 at the bottom of each column. Implemented in `Board.ts:idToAlgebraic` and `GameEngine.ts:moveToNotation`.

**Online sync** uses polling (no WebSockets). Game state and move tree are serialized to JSON columns (`state_json`, `tree_json`) in the `rooms` table.
