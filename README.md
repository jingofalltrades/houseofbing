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
2. On the laptop or browser connected to the TV, open the **Open TV screen** link (the room link with `&tv=1` added). It shows the QR code in the lobby, then the timer and cards for each phase, the reveal with standings, and final standings. It has no controls and does not take a seat. Click it once to go full screen. **Show QR on screen** is still there if you only want the QR. Guests scan it, enter a name and take a seat. They can also go to the site and type the code.
3. Use **Add test bots** to rehearse with a full table before guests arrive.
4. Set cards, timers and scoring in Game settings. The quick buttons between rounds switch the next round to 8, 12 or 16 cards (16 for sudden death).
5. Keep the host device open and awake during rounds. It runs the timers and scoring.

Host on a second device with `?room=CODE&host=1` added to the URL.

## Things to know

- There is no security. The card answers are stored in the same open database as everything else, so a guest with dev tools could read them. The room code is the only separation between games.
- Delete the Firebase project, or lock the rules, after the party.
- Firebase's free Spark plan covers this use: 100 simultaneous connections, 1 GB stored, 10 GB per month downloaded.
- GitHub and Vercel commits need to come from the email on the Vercel account.

## Files

- `index.html`: page markup and styles
- `game.js`: game logic, host and player views, scoring
- `tv.js`: read-only TV screen (`?room=CODE&tv=1`)
- `store.js`: Firebase adapter, scoped to a room
- `firebase-config.js`: your Firebase settings
- `database.rules.json`: the open rules to paste into Firebase
