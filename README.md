# 🧩 Rebus Puzzle Game

A web-based party game where two teams race to guess a well-known English saying from **three pictures**. It is designed for a mixed-age audience and uses everyday visuals and classic idioms, with no slang and no tricky phonetic puns.

Example: 🐟 + 💧 + ❌ → *"Fish out of water"*

| Setup screen | Game screen |
|---|---|
| ![Setup](docs/setup.png) | ![Game](docs/game.png) |

## Features
- **Two teams**, with editable team names and a live score tally
- **60-second round** with a very large visible countdown and a progress bar. The timer turns red and ticks for the last 10 seconds.
- **Two modes**: **Easy** (105 puzzles) and **Advanced** (135 puzzles)
- **Large pictures**, sized to be readable from about 12 feet away on a TV or projector
- **Host buttons**: mark which team got it right, skip, or reveal the answer
- **Sounds**: a 3-2-1 countdown, a start fanfare, a correct-answer chime, last-10-seconds ticks, and an end buzzer. All are generated in the browser with Web Audio, so there are no audio files.
- Puzzles are shuffled and don't repeat within a round
- **No database and no install**. It runs offline.

## Live on Tanzu Platform
https://rebuspuzzle.apps.west.tnz-field-epc.lvn.broadcom.net

Deploy with `cf push` (uses `manifest.yml`).

## How to run
Either:
- Double-click `index.html`, or
- Run `python3 -m http.server 8000` in this folder and open http://localhost:8000

Press **F11** for fullscreen on a big screen.

## How to play
1. Enter team names, choose **Easy** or **Advanced**, and click **Start Game**.
2. After the 3-2-1 countdown and fanfare, three pictures appear and the 60 seconds begin.
3. Both teams try to work out the saying. The first team to say it correctly gets the point. The host clicks that team's **got it** button, and the answer flashes for about 2 seconds before the next puzzle.
4. If nobody gets it, click **Skip**. Click **Answer** to show the solution.
5. When time runs out, the winner is announced. You can then play again or go back to the menu.

### Keyboard shortcuts
| Key | Action |
|---|---|
| `1` / `2` | Team 1 / Team 2 got it |
| `S` or `→` | Skip |
| `R` | Reveal answer |
| `Space` | Pause / resume |

## Project structure
| File | Purpose |
|---|---|
| `index.html` | Page layout: setup, game and result screens |
| `style.css` | Large-format styling that scales with screen size |
| `game.js` | Game logic: timer, scoring, sounds, controls |
| `puzzles.js` | All puzzles, as `[image1, image2, image3, answer]` |
| `docs/` | Screenshots used in this README |

## Adding your own puzzles
Open `puzzles.js` and add a line to the `easy` or `advanced` list:
```js
["🐟","💧","❌","Fish out of water"],
```
Use exactly 3 emoji, followed by the answer text.
