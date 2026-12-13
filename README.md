# The House of Bing

Devil's Plan meets Jackbox Party. A night of party mini games on everyone's phone, with a host control room, a toggleable lineup and shared ticket scoring.

## Set up (one time)
1. Create a Firebase project and add a Realtime Database (start in test mode, or paste `database.rules.json` into the Rules tab).
2. Add a web app in Project settings and copy its `firebaseConfig` into `firebase-config.js`.
3. Deploy on Vercel: import this repo, Framework Preset "Other", no build command.

## Run a night
1. Open the site and tap **Create a room**. You get a four-letter code and a QR code (Invite tab).
2. Guests scan the QR code or enter the code, then type a name.
3. **Lineup tab**: switch games on or off, reorder, edit settings, add story cards.
4. **Players tab**: add test bots to rehearse, adjust tickets, remove players.
5. **Run tab**: start the night. Move on with Next, or tap **Run now** on any item to call an audible.

Keep the host device awake and on this page. It runs the timers.

## Games
- Memory Poker
- House Spy: everyone draws a secret word, a few spies only know the category, the room votes.
- Sketch Relay: drawing telephone in chains of about five, with a playback on the big screen.
- Birthday Bluff: fake answers to questions about the birthday pair. Edit the questions and real answers in the Lineup tab.

The three party games show their public view (drawings, answers, reveals) on the host's Run tab, so put the host device on the TV for now.

Add more: `docs/ADDING-A-GAME.md`.

## Notes
Rules are open on purpose for a private party. Before any public release, lock the database rules, add a host token and expire old rooms.
