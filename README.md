# The House of Bing

Devil's Plan meets Jackbox Party. A night of party mini games on everyone's phone, with a host control room, a toggleable lineup and shared ticket scoring.

## Set up (one time)
1. Create a Firebase project and add a Realtime Database (start in test mode, or paste `database.rules.json` into the Rules tab).
2. Add a web app in Project settings and copy its `firebaseConfig` into `firebase-config.js`.
3. Deploy on Vercel: import this repo, Framework Preset "Other", no build command.

## Run a night
1. Open the site and tap **Create a room**. You get a four-letter code and a QR code (Invite tab).
2. On the computer connected to the TV, open **Open TV screen** from the Invite tab (the join link with `&tv=1`). It shows the QR code in the lobby, each game's shared view, results between games, story cards and final standings. It has no controls and takes no seat. Click it once for full screen.
3. Guests scan the QR code or enter the code, then type a name.
4. **Lineup tab**: switch games on or off, reorder, edit settings, add story cards.
5. **Players tab**: add test bots to rehearse, adjust tickets, remove players.
6. **Run tab**: start the night. Move on with Next, or tap **Run now** on any item to call an audible.

Keep the host device awake and on this page. It runs the timers.

## Games
- Memory Poker

Add more: `docs/ADDING-A-GAME.md`.

## Notes
Rules are open on purpose for a private party. Before any public release, lock the database rules, add a host token and expire old rooms.
