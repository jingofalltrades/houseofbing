# The House of Bing

**Devil's Plan meets Jackbox Party.**

A web app that runs a night of party mini games on everyone's phone. One person hosts, everyone else joins with a room code or QR code, and every game feeds one shared tally of tickets.

## What it is

- A **platform with swappable games**. The shell handles rooms, players, the lineup, scoring and story beats. Each game is a plug-in module.
- A **host control room**. The host switches games on or off, reorders them, edits settings and can jump to any game mid-night (calling an audible).
- A **meta layer**. Story cards between games carry the narrative. Tickets earned across games feed the end-of-night prize carnival.
- **Shared scoring**. Every game reports points per player. The host can add or subtract tickets at any time.

## Why

The first use is a joint birthday party in 2027: about 20 guests, a collaborative opener puzzle, several mini games, ticket earnings and a prize carnival. The games should be easy to prototype and swap before the final lineup is chosen, and fun enough that friends can run their own nights afterwards.

## Principles

1. Phones are the controllers. Nothing needs installing.
2. The host can always change course. Shorten the night, skip a game or reorder on the spot.
3. A game is one file. Adding a game should not touch the shell.
4. Private party first. Security is light on purpose. Hardening is a separate step before any public release.

## Roadmap

1. Platform shell, Memory Poker (game 1), lineup and audibles, shared tickets. Done.
2. More games: Hit or Stay, Secret Code, Card Janggi, bluffing and drawing games.
3. Meta game and narrative: story cards with per-player secrets and bonuses.
4. Friends mode: locked database rules, a host token, room expiry, original names and art for any public version.
