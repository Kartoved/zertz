# Publishing ZERTZ on Yandex Games — plan

Status: **planned, not started** (2026-10-12). The site has a domain but nobody
finds it; Yandex Games is the first place to publish because its catalogue brings
players who browse for games. APK (RuStore/TWA) and iOS are postponed; a Habr
article ("how I built online ZERTZ") comes later.

Requirements below are from the Yandex Games docs, revision of 2026-10-09
(numbers like 1.12 are their rule numbers). They change — re-read the
[requirements page](https://yandex.ru/dev/games/doc/ru/concepts/requirements)
before starting.

## Two hard conditions

1. **A contract before moderation.** Without it the Console does not open
   moderation. A Russian individual without a status cannot sign: become
   **self-employed** (НПД, free, ~10 minutes in the «Мой налог» app; no income —
   no tax, income is taxed 6%, Yandex issues the receipts) or an ИП.
   Self-employed flow: Console → Profile → Documents → Contract → «Стать
   самозанятым» → register in «Мой налог» → «Отправить запрос» → grant Yandex
   permissions in «Мой налог» → «Проверить». Takes 1–3 working days. Payouts
   monthly, minimum 3000 ₽.
2. **Monetization is mandatory** (1.12): SDK ads or in-app purchases. A purely
   non-commercial release is impossible here. The least intrusive minimum: a
   fullscreen ad after a game ends (a "logical pause", 4.4), optionally a sticky
   banner. Ads only through the SDK (4.1); pause sound and gameplay during
   fullscreen ads (4.7).

## Rights

Rule 3.5: the one who submits must hold the rights to the materials. ZERTZ
belongs to Kris Burm (GIPF Project). He knows about the app — get his OK **in
writing, naming Yandex Games**, in case moderation asks.

## Architecture decision

A separate **`yandex` build** of the same client, talking to the **same server
and player pool** as the site — Yandex players and site players meet in one
lobby, which matters more than anything for a niche game.

Already in place: `API_BASE` reads `VITE_API_URL` (`src/db/apiClient.ts`), and the
server runs `cors()` open (`server/server.js`).

## What the build must do

| Yandex rule | Work |
|---|---|
| Own registration forbidden; guest play mandatory (1.2, 1.2.2) | Sign-in by the Yandex player. Guests have a permanent `player.getUniqueID()` too. New `POST /api/auth/yandex`: verify the signed player, find/create a user by a new `users.yandex_id`, return our JWT. Guests get an account keyed by the same id. |
| Sign-in only after a deliberate action that states the benefit (1.2.1) | A «Войти через Яндекс» button with the benefit ("keep your rating on every device") → `ysdk.auth.openAuthDialog()`. |
| No external links at all (8.4) | In the `yandex` build hide: «Скопировать ссылку», external links in News, study share links, magic link / email auth, push, PWA install. Global chat: render links as plain text (players would post links otherwise). |
| Must not depend on the URL it is opened at (1.18) | `BrowserRouter` → `MemoryRouter` (`src/App.tsx`), relative `base` in Vite, no service worker / `VitePWA`. |
| External hosts only via CSP approval | Console → game → **CSP** tab: add our domain with a reason. No paths, ports or IPs; `https`/`wss` only. Game assets must ship in the archive, not be loaded from our host. |
| SDK init and lifecycle exactly per docs (1.1, 1.19) | `YaGames.init()`; `LoadingAPI.ready()` when the menu is usable; `GameplayAPI.start()/stop()` around a game; handle `game_api_pause` / `game_api_resume`. |
| Sound stops when focus is lost (1.3) | Mute on pause events and `visibilitychange`. |
| Language auto-detected via SDK (2.14) | `ysdk.environment.i18n.lang` → `ru` / `en` (Yandex has no Esperanto). |
| No page scroll / pull-to-refresh; main screen visible without scroll (1.10) | `overscroll-behavior: none`; the main menu scrolls inside its own container. |
| Long press: no text selection, no context menu (1.6.1.8, 1.6.2.7) | `user-select: none`, suppress `contextmenu` (keep the board's right-click arrows). |
| Progress survives reload and rotation (1.9) | Already true for online games (server state). Check local games. |
| Privacy policy and licence as text inside the game (3.5) | A screen with both. |
| Archive ≤ 100 MB unpacked, `index.html` at root, no spaces/Cyrillic in file names (1.21, 1.22) | Zip `dist/` of the `yandex` build. |
| "Interactive AI" forbidden (1.23) | Means generative AI; our minimax bot is not that. |

## Verifying the signed player (server)

```js
// client
const player = await ysdk.getPlayer({ signed: true });
await fetch(`${API_BASE}/api/auth/yandex`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: player.signature });
```

`signature` is `<base64 HMAC>.<base64 JSON>`. Server: decode the JSON part,
HMAC-SHA256 it with the game's **secret key**, compare base64 digests.

```js
const [sign, data] = signature.split('.');
const json = Buffer.from(data, 'base64').toString('utf8');
const ok = crypto.createHmac('sha256', SECRET).update(json).digest('base64') === sign;
```

**Open:** the docs show the secret key under **In-app purchases → Settings**
and do not say whether it exists without purchases connected. Check in the
Console once the draft exists. Without the key the server cannot tell a forged
id from a real one.

## The empty-lobby risk

Not a written rule, but it decides the game's fate: a rating of **30 or below
for 3 weeks gets the game delisted** (2.13), and a visitor who meets an empty
lobby leaves and rates low. The bot is parked, but the existing levels (Novice,
Amateur) are enough for a cheap safety net: if matchmaking finds nobody in ~20 s,
offer «Сыграть с ботом», honestly labelled as a bot.

## Who does what

**The author:**
1. Become self-employed (unless already self-employed or ИП).
2. Create a developer account in the Console — the Yandex ID must have a login
   on `@yandex.ru`.
3. Sign the contract in the Console.
4. Get Kris Burm's written OK.
5. Create a game draft; add the domain on the CSP tab; look for the secret key.

**Code (can start before the account exists — Yandex has a local launch mode
with SDK mocks and no CSP):**
1. `yandex` build mode: `MemoryRouter`, relative base, no PWA, SDK script,
   `VITE_API_URL` = the domain.
2. Server: `users.yandex_id`, `POST /api/auth/yandex`.
3. Hide external links / own auth / push / PWA in the `yandex` build; plain-text
   links in chat.
4. SDK lifecycle, language, sound, fullscreen ad after a game.
5. CSS: no page scroll, no selection.
6. "No opponent → play the bot" fallback.
7. Privacy policy + licence screen.

**Then the draft:** title (unique in the catalogue, same in every language,
better without the word "игра"), «Об игре», «Как играть» (controls described in
full), icon and cover (not screenshots), screenshots of real gameplay, category
(board / logic), age rating, platforms, orientation. Moderation usually takes
3–5 working days.

## Open questions

- Is the author already self-employed or an ИП?
- Global chat in the `yandex` build: keep with links unclickable, or hide?
- Invites: a room link to our site is forbidden. Yandex may support a launch
  payload on the game URL (`?payload=…`) for invite links inside the catalogue
  — check the SDK docs.

## Sources

- [Requirements](https://yandex.ru/dev/games/doc/ru/concepts/requirements)
- [Quick start](https://yandex.ru/dev/games/doc/ru/concepts/quick-start)
- [Developer account](https://yandex.ru/dev/games/doc/ru/console/manage-account)
- [Self-employed partners](https://yandex.ru/dev/games/doc/ru/payments/self-employed)
- [Monetization](https://yandex.ru/dev/games/doc/ru/services/about-monetization)
- [Adding a game, CSP](https://yandex.ru/dev/games/doc/ru/console/add-new-game)
- [Local launch](https://yandex.ru/dev/games/doc/ru/concepts/local-launch)
- [Player data (SDK)](https://yandex.ru/dev/games/doc/ru/sdk/sdk-player)
- [Purchases, signature check](https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases)
