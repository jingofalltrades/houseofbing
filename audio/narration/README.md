# Narrator recordings

Put a recording of a narration line at `audio/narration/<game id>/<line id>.mp3`
(`.m4a`, `.wav` and `.ogg` also work). Example: `audio/narration/memory-poker/open.mp3`.

Game ids: `memory-poker`, `house-spy`, `sketch-relay`, `birthday-bluff`, `fragments`.
Line ids and words are in `narration/scripts.js`. `narrator.html` lists every line with its
file path, shows which ones have a recording, and plays them.

A line with no recording falls back to the browser's speech voice, or to text only,
depending on the Sound setting on `narrator.html` (saved per browser).
