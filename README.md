# The House of Bing

Devil's Plan meets Jackbox Party. A night of party mini games on everyone's phone, with a host control room, a toggleable lineup and shared ticket scoring.

## Set up (one time)
1. Create a Firebase project and add a Realtime Database (start in test mode, or paste `database.rules.json` into the Rules tab).
2. Add a web app in Project settings and copy its `firebaseConfig` into `firebase-config.js`.
3. Deploy on Vercel: import this repo, Framework Preset "Other", no build command.
4. In the Firebase console, open Realtime Database > Rules, paste `database.rules.json` and Publish. This lets the site store the admin passcode (`site/admin`).
5. Set the site admin passcode right away: open the site, tap **Admin** at the bottom of the start page, and type a passcode twice (8+ characters; a few words works well). Until it is set, anyone who opens the site could set it. Works from a phone or iPad.
6. For "Your rooms" on any device (optional Google sign-in on the start page): in Firebase, Authentication, Sign-in method, turn on Google; under Authentication, Settings, Authorized domains, add the site's domain (for example `yoursite.vercel.app`). The rules from step 4 already include `users/{uid}` (readable and writable only by that signed-in user). Without this the start page still lists rooms on the same device.

### Admin tools
The start page's Setup card (narrator page) and Delete an old room are hidden from visitors. Tap **Admin** at the bottom of the start page and enter the admin passcode to show them on that device; **Lock** hides them again, and **Change passcode** needs the current one. `narrator.html` asks for the same passcode. This is separate from each room's host code.

Only a salted hash is stored, at `site/admin` in the database. The database rules let anyone set it while it is empty, and after that only replace it with proof of the current passcode. Forgot it: delete `site/admin` in the Firebase console (Realtime Database > Data) and set a new one. On a computer you can instead run `node tools/admin-hash.js` and commit `admin-config.js`; a passcode set there wins over the database one.

How strong it is: this is a static site, so the check runs in the browser. It keeps guests from stumbling onto these tools. It does not stop someone determined who reads the site's code and edits their own browser storage, and the database rules for rooms are still open (anyone with a room code can read or change that room, including its host code; only `users/{uid}` needs a sign-in). The hash is stretched (200,000 rounds of SHA-256), so a long passcode can't be guessed from the stored hash in practice; a short one could.

## Run a night
1. Open the site and tap **Create a room**. You get a four-letter code and a QR code (Invite tab).
2. On the computer connected to the TV, open **Open TV screen** from the Invite tab (the join link with `&tv=1`). It shows the QR code in the lobby, each game's shared view, results between games, story cards and final standings. It has no controls and takes no seat. Click it once for full screen.
3. Before the party, open **Guest list and photo booth** from the Invite tab, add every guest's name and give each a default photo (any picture of them). Guests scan the QR code or enter the code and tap their name; walk-ins can type one. At the door, tap a guest in the booth to take a consistent framed photo, which replaces their default on the leaderboard. Anyone without a photo gets a drawn portrait.
4. **Lineup tab**: switch games on or off, reorder, edit settings, add story cards.
5. **Players tab**: add test bots to rehearse, adjust tickets, remove players.
6. **Run tab**: start the night. Move on with Next, or tap **Run now** on any item to call an audible.

Keep the host device awake and on this page. It runs the timers.

## Leaderboard on the TV
The Invite tab has two leaderboard links. **Open on TV** shows everyone's tickets across the night, live, with each game's share and a +N flash when someone scores. Past 8 guests it switches to two columns. **Open with host controls** adds the final reveal: hide every name, then uncover places from last to first. Every screen showing the board follows along, so run it from your phone. Space or the right arrow also reveals the next place, so a presentation clicker works.

Test bots are hidden on the board unless "Show test bots" is ticked (or add `&bots=1` to the address).

## Games
- Memory Poker
- House Spy: everyone draws a secret word, a few spies only know the category, the room votes.
- Sketch Relay: drawing telephone in chains of about five, with a playback on the big screen.
- Fragments: a team memory game after Fragments of Memory. The TV shows a generated party scene, then teams answer questions about it with a rotating captain. Halfway through, a second look shows only a few rooms.
- Birthday Bluff: fake answers to questions about the birthday pair. Edit the questions and real answers in the Lineup tab.

The three party games draw their public view (drawings, answers, playback, reveals) on the TV screen (`?room=CODE&tv=1`) and on the host's Run tab.

Add more: `docs/ADDING-A-GAME.md`.

## Tests
- `node --test tests/*.test.js`: leaderboard logic.
- `node tests/e2e-leaderboard.js`: plays Memory Poker rounds with bots in headless Chromium against `tests/fake-firebase.js` (an in-memory Firebase stand-in) and checks the board and the final reveal. Needs Playwright.

## Notes
Rules are open on purpose for a private party. Before any public release, lock the database rules, add a host token and expire old rooms.
