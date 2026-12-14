# Narrator recordings

The easy way: open `narrator.html` (start page > Setup, admin passcode) and record each line there.
Takes are saved in the database at `narration/` and every room's TV plays them.

Files here are the fallback for a line with no take recorded in the app: put a recording at
`audio/narration/<game id>/<line id>.mp3` (`.m4a`, `.wav` and `.ogg` also work).
Example: `audio/narration/memory-poker/open.mp3`.

Game ids: `memory-poker`, `house-spy`, `sketch-relay`, `birthday-bluff`, `fragments`.
Line ids and words are in `narration/scripts.js`.

A line with neither falls back to the browser's speech voice, or to text only,
depending on the Sound setting on `narrator.html` (saved per browser).
