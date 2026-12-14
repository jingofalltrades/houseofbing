# The House of Bing

Devil's Plan meets Jackbox Party. A static web app (no build step) hosted on Vercel, with Firebase Realtime Database for shared state. See `docs/VISION.md`.

## Layout
- `index.html`: markup and script order.
- `styles.css`: all styles.
- `core/store.js`: Firebase wrapper (`doc`, `collection`, `scope`).
- `core/portrait.js`: `HOBPortrait`, drawn stand-in portraits per player id, or the guest's photo from `photos/{id}` (480x640 JPEG data URL). `fromVideo`/`fromFile` make the 3:4 crop.
- `core/shell.js`: rooms, players, lineup (plan), night state machine, shared scoring, host, player and TV screens (`?tv=1`, read-only). Reads `photos/` and draws every guest through `face()` (also `HOB.face`, `ctx.face`). Phone join screen: guest-list names are 2:3 player cards (`.pcard`, tap to claim); typing a name is folded behind "Not on the list?" (`#join-more`) unless nobody is on the list.
- `booth.html`, `booth.js`: host-only guest list (players with `expected:true` until they claim their name on a phone), default photos, and the arrival photo booth camera.
- `core/board.js`: `HOBBoard`, the ranked board (portrait banners) and its ranking logic. The TV uses it for round standings in every game, the overall standings between games (animated in from last place up) and the end of the night (final reveal run from the host's Run tab, `night/reveal`).
- `core/export.js`: `HOBExport`, keepsakes. Draws the final standings poster (podium plus list) and a player card per guest (1000x1400, VCT agent-card look) on a canvas, then saves JPEG (share sheet to Photos on iPhone/iPad, download elsewhere), PDF (hand-written writer, cards at 2.5x3.5 in, nine per Letter page) or prints. Buttons: host Run tab at the end (Final standings, All player cards), Players tab (Card per guest), guest phone end screen (Save my player card). Photos are data URLs so the canvas stays untainted.
- `leaderboard.html`, `leaderboard.js`: optional leaderboard-only page for a second screen. The TV screen (`?tv=1`) already shows all standings.
- `narration/scripts.js`: the narrator's words for each game's intro (one file, easy to edit). A line's `scene` names its animated picture in `narration/scenes.js`; `core/explainer.js` (`HOBExplainer`) draws it on the TV as a game-show style explainer (badge, diagram that builds up, subtitle). Games with no scenes yet keep the plain text layout. Memory Poker is the pilot. Slides slam in and the old one swipes out left; host Previous/Replay/Next/Skip buttons (and arrow keys, R, End on host or TV) send `intro.step`, applied relative to the TV's current slide. The TV shows a tap-for-sound prompt until touched once (browsers keep speech and audio silent until then). `core/narrator.js`: `HOBNarrator`, fills in numbers from the game's settings and plays each line from `audio/narration/<game>/<line>.mp3` if present, else browser speech (low pitch), else text. `narrator.html`, `narrator-page.js`: preview every line, set this device's voice, see which lines are recorded. Recordings are static files, the same for every room; the start page's Setup card links here (no room needed).
- `games/party-kit.js`: shared helpers for the party games (`HOB.kit`). Load before the games that use it.
- `games/*.js`: one file per game, registered with `HOB.register`. See `docs/ADDING-A-GAME.md`.
- `admin-config.js`, `core/admin.js`: site-wide admin passcode (`HOBAdmin`), separate from room host codes. Only a salted SHA-256 hash is stored (`window.HOB_ADMIN = {salt, iter, hash}`, `null` = not set); set or change it with `node tools/admin-hash.js`. Unlock is per device (`localStorage['hob-admin']`). It shows the start page's `.admin-only` items (Setup card, Delete an old room) and opens `narrator.html`. Client-side only: it hides the UI, it is not access control.
- `firebase-config.js`: public web config. `database.rules.json`: open rules (private party only).

## Data under `rooms/CODE/`
`night/plan` (items may have `intro:false`), `night/state` (`phase:'intro'` with `intro:{n, from, step?}` plays the narrated intro on the TV before `phase:'running'`), `night/scores` (`runs/{id}` carry `key` (lineup item) and `done`; a replay moves the earlier run to `replaced/`), `night/reveal`, `players/{id}` (`expected:true` = on the guest list, not joined; filter these out of play; `addedAt` = added from the guest list, otherwise typed in on a phone), `moved/{oldId}` (`{to}`: the host merged a typed-in player into a guest-list entry; that phone switches to `to`), `photos/{id}` (`{url, kind:'default'|'booth', at}`), `host` (`pin`: 6-digit host code that opens the host screen on any device via the start page's "Host an existing room" or `?room=CODE&host=PIN`; `?host=1` only works before a pin exists; `lease:{id, dev, at}`: the host screen that ends timed phases, heartbeat 4s, taken over after 12s quiet or by "Run timers here"; games check `ctx.leads()`, not `ctx.isHost`, before acting on a timer), `games/{runId}/...`.

Deleting: the host's Players tab has a Delete data card (game history and scores = `night/scores`, `night/reveal`, `games/`; all photos = `photos/`; the whole room = `rooms/CODE`), each confirmed by typing the room code. Every screen treats `host/pin` going missing after it was seen as "room deleted" and goes to the start page, so nothing writes the room back. The start page's Delete an old room needs the host code (rooms from before host codes need none). Photos are data URLs in RTDB, nothing is in Firebase Storage.

Style: leaderboard.html and booth.html use the VCT-inspired look (`html.vct` in styles.css). The whole app (host, phones, `?tv=1`, games) uses the same look: tokens in `:root`, overrides at the end of styles.css.

## Conventions
- Plain ES5-style scripts, no bundler, no framework.
- Host client owns timers and score writes.
- Guard against RTDB dropping empty arrays and objects.
- Git identity for commits: jingofalltrades@gmail.com.

## Testing
- `node --check` each script.
- Pure logic: `node -e "require('./games/memory-poker.js')"`.
- Unit tests: `node --test tests/*.test.js`. Leaderboard end to end: `node tests/e2e-leaderboard.js`. Guest photos on every screen: `node tests/e2e-photos.js`. Host back/restart: `node tests/e2e-back.js`. Get ready for the party (Players tab: keeps setup, guest-list names back to `expected`, bots and self-joined players removed, scores and `games/` cleared): `node tests/e2e-party-reset.js`. Intros end to end: `node tests/e2e-intro.js`. Admin passcode: `node --test tests/admin.test.js`, and the start page and narrator lock in `e2e-party-reset.js` (tests serve a test `admin-config.js`, passcode `party admin`). Host code and two host screens: `node tests/e2e-host-access.js`. Wrong name fixes (phone "Not you?", host merge and put back on the list): `node tests/e2e-leave.js`. Permanent deletes (host Delete data card, deleted room sends every screen to the start page, start page Delete an old room, booth photo/guest delete): `node tests/e2e-delete.js`. Explainer scenes: `node --test tests/explainer.test.js`. Keepsakes (poster, cards, PDF, print, phone share): `node tests/e2e-export.js` (`OUT=dir` keeps the images, `FONTS=1` loads the real fonts through the proxy). A whole night on the TV (round standings in all five games, overall board, final reveal): `node tests/e2e-tv-standings.js` (about 4 minutes). `TV=1180x820` before `e2e-tv-standings.js` or `e2e-intro.js` runs the TV at iPad landscape size.
- End to end: serve the folder, stub `firebase` with an in-memory shim, drive host and players in separate Playwright contexts.
