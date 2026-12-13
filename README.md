# Memory Poker night

A party version of the Memory Poker mini game from The Devil's Plan season 3. Guests join on their phones, memorize a grid of cards on a countdown, then pick two lettered cards to make the best poker hand with three shared cards. The host runs rounds, timers, card counts and scoring.

It is a static site (no build step) that keeps its shared state in Firebase Realtime Database.

## Set up (about 10 minutes)

1. **Firebase project.** Go to the Firebase console, create a project, then Build > Realtime Database > Create database. Pick a location near you and start in locked mode.
2. **Rules.** In the database's Rules tab, paste the contents of `database.rules.json` and publish. These rules let anyone with the link read and write. That is fine for a private party and the data is throwaway.
3. **Web app config.** Project settings > General > Your apps > add a Web app. Copy the config values into `firebase-config.js`. The `databaseURL` must be filled in.
4. **Deploy.** Import this repo in Vercel. Framework preset: Other. No build command, no output directory. Open the deployed URL.

## Running a game

1. Open the site and tap **Create a room**. You get a 4-letter code and a QR code. This device is the host.
2. Tap **Show on screen** to put the QR on a TV. Guests scan it, enter a name and take a seat. They can also go to the site and type the code.
3. Use **Add test bots** to rehearse with a full table before guests arrive.
4. Set cards, timers and scoring in Game settings. The quick buttons between rounds switch the next round to 8, 12 or 16 cards (16 for sudden death).
5. Keep the host device open and awake during rounds. It runs the timers and scoring.

Host on a second device with `?room=CODE&host=1` added to the URL.

## Party ticket ledger and leaderboard

Every game room pays its tickets into one party-wide ledger, so guests carry a single balance from game to game.

- The party code lives in `firebase-config.js` (`PARTY_ID`, default `BING2027`). A host can change it per room in Game settings. Leave it empty to keep tickets inside the room.
- A guest is identified by their device, so they need to join each game from the same phone and browser.
- Memory Poker pays after every reveal, and again when the host re-scores or uses the +/− buttons. Payments overwrite rather than add, so re-scoring never double counts. Resetting a room starts a fresh run: tickets already paid stay in the ledger.
- `leaderboard.html` is the TV screen. It updates live, flags who just gained tickets, and goes two-column past 8 guests. Add `?host=1` (or tap Host controls) for the host panel: give or take tickets for side bets, remove a payment, rename the party or its points, clear test bots, and run the final reveal, which hides everyone and uncovers places from last to first. Space or the right arrow reveals the next place.
- Test bots pay in too, so you can rehearse the leaderboard. They are hidden on the board unless "Show test bots" is ticked. Remove them from the host panel before guests arrive.

### Adding a new game to the ledger

Load `ledger.js`, connect with `Ledger.connect(firebase.database(), PARTY_ID)`, register players with `setGuests([{id, name}])` and pay with `pay([{key, guest, amount, game, label, room}])`. Build `key` with `Ledger.key(game, room, run, round, guestId)` so the same payment always has the same key. An amount of 0 deletes the entry; negative amounts take tickets away.

## Tests

- `node --test tests/*.test.js` runs the ledger unit tests.
- `node tests/e2e-ledger.js` plays rounds with test bots in a headless browser against `tests/fake-firebase.js`, an in-memory stand-in for Firebase, and checks the ledger totals and leaderboard. Needs Playwright.

## Things to know

- There is no security. The card answers are stored in the same open database as everything else, so a guest with dev tools could read them. The room code is the only separation between games.
- Delete the Firebase project, or lock the rules, after the party.
- Firebase's free Spark plan covers this use: 100 simultaneous connections, 1 GB stored, 10 GB per month downloaded.
- GitHub and Vercel commits need to come from the email on the Vercel account.

## Files

- `index.html`: page markup and styles
- `game.js`: game logic, host and player views, scoring
- `store.js`: Firebase adapter, scoped to a room
- `ledger.js`: the party ticket ledger shared by every game
- `leaderboard.html`, `leaderboard.js`: the party leaderboard and its host panel
- `firebase-config.js`: your Firebase settings
- `database.rules.json`: the open rules to paste into Firebase
