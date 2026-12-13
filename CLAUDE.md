# The House of Bing

Devil's Plan meets Jackbox Party. A static web app (no build step) hosted on Vercel, with Firebase Realtime Database for shared state. See `docs/VISION.md`.

## Layout
- `index.html`: markup and script order.
- `styles.css`: all styles.
- `core/store.js`: Firebase wrapper (`doc`, `collection`, `scope`).
- `core/portrait.js`: `HOBPortrait`, drawn stand-in portraits per player id, or the guest's photo from `photos/{id}` (480x640 JPEG data URL). `fromVideo`/`fromFile` make the 3:4 crop.
- `core/shell.js`: rooms, players, lineup (plan), night state machine, shared scoring, host, player and TV screens (`?tv=1`, read-only). Reads `photos/` and draws every guest through `face()` (also `HOB.face`, `ctx.face`).
- `booth.html`, `booth.js`: host-only guest list (players with `expected:true` until they claim their name on a phone), default photos, and the arrival photo booth camera.
- `leaderboard.html`, `leaderboard.js`: TV leaderboard and final reveal for a room. Read-only except `night/reveal`.
- `games/party-kit.js`: shared helpers for the party games (`HOB.kit`). Load before the games that use it.
- `games/*.js`: one file per game, registered with `HOB.register`. See `docs/ADDING-A-GAME.md`.
- `firebase-config.js`: public web config. `database.rules.json`: open rules (private party only).

## Data under `rooms/CODE/`
`night/plan`, `night/state`, `night/scores` (`runs/{id}` carry `key` (lineup item) and `done`; a replay moves the earlier run to `replaced/`), `night/reveal`, `players/{id}` (`expected:true` = on the guest list, not joined; filter these out of play), `photos/{id}` (`{url, kind:'default'|'booth', at}`), `games/{runId}/...`.

Style: leaderboard.html and booth.html use the VCT-inspired look (`html.vct` in styles.css). The whole app (host, phones, `?tv=1`, games) uses the same look: tokens in `:root`, overrides at the end of styles.css.

## Conventions
- Plain ES5-style scripts, no bundler, no framework.
- Host client owns timers and score writes.
- Guard against RTDB dropping empty arrays and objects.
- Git identity for commits: jingofalltrades@gmail.com.

## Testing
- `node --check` each script.
- Pure logic: `node -e "require('./games/memory-poker.js')"`.
- Unit tests: `node --test tests/*.test.js`. Leaderboard end to end: `node tests/e2e-leaderboard.js`. Guest photos on every screen: `node tests/e2e-photos.js`. Host back/restart: `node tests/e2e-back.js`.
- End to end: serve the folder, stub `firebase` with an in-memory shim, drive host and players in separate Playwright contexts.
