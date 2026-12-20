# Adding a game

1. Create `games/your-game.js`.
2. Add `<script src="games/your-game.js"></script>` to `index.html` after `core/shell.js`.
3. Register it:

```js
HOB.register({
  id: 'your-game',
  name: 'Your Game',
  blurb: 'One line for the lineup.',
  minPlayers: 2,
  defaults: { rounds: 3, seconds: 30 },
  settings: [ // rendered in the host's Lineup tab
    { key: 'rounds', label: 'Rounds', type: 'number', min: 1, max: 20, presets: [3, 5] },
    { key: 'title', label: 'Label', type: 'text' },
    { key: 'hard', label: 'Hard mode', type: 'checkbox' },
    { key: 'list', label: 'Long text', type: 'textarea', hint: 'Optional help line' },
    { key: 'look', label: 'A choice', type: 'select', options: [{ v: 'a', label: 'Option A' }, { v: 'b', label: 'Option B' }], hint: 'Optional help line' },
    { key: 'who', label: 'Some guests', type: 'players', max: 2, hint: 'Tap guest names (guest list and joined, not bots); saved as comma-separated player ids' }
  ],
  create(ctx) {
    // build UI into ctx.playerEl (everyone) and ctx.hostEl (host only, otherwise null)
    return { destroy() {} };
  }
});
```

## Narrated intro

Before a game starts, the TV plays a narrated how-to-play intro and phones show a short version.
To give a new game one, add an entry keyed by its id to `narration/scripts.js` (lines and phone steps)
and a `FACTS` function in `core/narrator.js` that reads the numbers its lines quote from its settings,
plus the scoring rows. Add a case to `tests/narrator.test.js` that checks those numbers against the
game's own scoring function. Games without a script start straight away.

For an animated explainer (like Memory Poker's), add a scene function per line to `narration/scenes.js`
and name it on the line with `scene: '<name>'`. The first line's `show: 'title'` gets the shared title card.
Scenes are plain HTML strings built from the helpers in `core/explainer.js` (cards, flips, ticket pips,
guest faces) with CSS animations staggered by `style="--d:N"`. Once a game has scenes, every line uses them.

## The `ctx` object

| Member | Purpose |
|---|---|
| `db` | Store scoped to this run: `doc(path)` (get, set, update, delete, onSnapshot) and `collection(path)` (get, onSnapshot). Subscriptions are removed automatically when the run ends. |
| `hostEl`, `playerEl` | Fresh DOM containers for this run. `hostEl` is null for non-hosts. |
| `tvEl`, `isTV` | On the TV screen (`?room=CODE&tv=1`), `tvEl` is a full-screen container and `isTV` is true; everywhere else `tvEl` is null. Render a read-only view there; on the TV `playerEl` is detached, so skip player rendering. Never show secret picks. Shared classes live in `styles.css` under "TV screen". If a game draws nothing into `tvEl`, the TV is blank while it runs. |
| `myId`, `isHost`, `currency` | Who is running this code. |
| `now()` | Server-synced clock in ms. Use it for every timer. |
| `settings()`, `onSettings(cb)`, `setSettings(patch)` | Current settings. They change live when the host edits the Lineup tab. `setSettings` is host only. |
| `players()`, `onPlayers(cb)` | Array of `{id, name, bot?}`. |
| `totals()`, `onTotals(cb)` | Overall tickets per player id, and a callback when they change. |
| `gameScores()` | This game's tickets per player id, as last passed to `setScores`. |
| `tvStandings({pts, gain, detail})` | On the TV: this game's standings as the ranked board (portrait, place, name, tickets from the game). `pts` defaults to `gameScores()`, `gain` shows +N for the round, `detail` is text under each name. |
| `tvAfter(key, ms, redraw)` | On the TV: true once `ms` (default `HOB.roundBeat`, 9 s) have passed since the TV first asked about `key`; calls `redraw` then. Show a round's reveal first, then `tvStandings`. Party games use `HOB.kit.tvRoundStandings`. |
| `standingsCard({label, gain, pts})` | On phones: a card with the guest's place in this game, their tickets from it, their place tonight, and every player's game tickets. |

After every round, show the game's standings on the TV (and phones). Between games the shell shows the overall board, animated in, so games don't need to.
| `face(id)` | HTML for that guest's photo (booth or default, from `photos/{id}`) or their drawn portrait, 3:4. Put it before the name inside `.nm`, with the name in `<span class="nm-t">`. |
| `setScores(map)` | Host only. Report this game's points as `{playerId: points}`. Call again to correct them. |
| `finish()` | Host only. Ends the game and shows standings. |
| `nextGame()` | `{key, title}` of the next game in the lineup after this item (skipping interludes and story cards), or null. |
| `setWager(w)` | Host only. A bet that pays when another lineup item's game ends: `{target: key, ...}` saved on this run. The shell calls the registered game's `settle(w, targetGamePts, players, have)` when the target finishes and writes the result as this run's tickets. Used by Double or Safe. |
| `interval(fn, ms)` | A timer cleared when the run ends. |
| `esc`, `flash`, `enqueue` | HTML escape, toast message, serialized write queue. |

Registering with `interlude: true` makes the item a between-games interlude (games/choice.js): tagged CHOICE, added with its own Lineup button, left out of the default lineup and of "Game N of M".

## Rules of thumb

- Name host buttons `data-act` values freely. The shell ignores clicks inside the game's host panel.
- `games/party-kit.js` (`HOB.kit`) has shared helpers: timers, a render loop that calls you when a timed phase runs out, a finger drawing pad, bot scribbles and drawing tiles.
- `games/skill-kit.js` (`HOB.skill`) is for games of skill on the phone: a full-screen play surface that does not scroll or zoom, seeded random numbers so every phone gets the same sequence, tickets by place, and `sprint(def)`, which builds a whole timed game (practice, countdown, live race on the TV, results, standings) from an `arena` function. See `games/sharpshooter.js`. Time anything that matters on the phone with `performance.now()`, never by when a write reaches the database.

- Only the host client runs timers and writes scores.
- Realtime Database drops empty arrays, objects and null. Guard every read: `(x.list || [])`.
- Never write `undefined`. The store JSON-cleans values, but keep data plain.
- Keep pure logic (scoring, evaluators) at module scope and export it for node tests with `if (typeof module !== 'undefined') module.exports = {...}`.
- Bots: players with `bot: true` have no phone. The host client must submit their moves.
