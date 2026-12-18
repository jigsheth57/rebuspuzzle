# 🧩 Rebus Puzzle Game

A web-based party game where two teams race to guess a well-known English saying from **three pictures**. It is designed for a mixed-age audience and uses everyday visuals and classic idioms, with no slang and no tricky phonetic puns.

Example: 🐟 + 💧 + ❌ → *"Fish out of water"*

| Setup screen | Scan-to-host lobby |
|---|---|
| ![Setup](docs/setup.png) | ![Lobby](docs/lobby.png) |

| Big-screen game | Host's phone (answer index card) |
|---|---|
| ![Game](docs/game.png) | <img src="docs/host-phone.png" width="260" alt="Host phone"> |

| Result screen |
|---|
| ![Result](docs/result.png) |

## Features
- **Two teams**, with editable team names and a live score tally
- **60-second round** with a very large visible countdown and a progress bar. The timer turns red and ticks for the last 10 seconds.
- **Two modes**: **Easy** (105 puzzles) and **Advanced** (135 puzzles)
- **Large pictures**, sized to be readable from about 12 feet away on a TV or projector
- **Phone host**: starting a game shows a unique **QR code**. The host scans it and gets an **index-card view of the live answer**, plus buttons to award the point to whichever team answers first, post a hint, skip, pause, or start the game. The big screen never shows the answer unless you ask for it.
- **3 pre-written hints for every puzzle** (all 240). The host taps **💡 1**, **💡 2** or **💡 3** on the phone and the hint appears in large text under the pictures for both teams. The hints get more revealing: **1** what the saying means, **2** the word count and first letter, **3** about half the words with blanks for the rest. The host sees all three on the answer card first, so they know what they are posting.
- **On-screen host buttons** still work too: mark which team got it right, skip, or reveal the answer
- **Sounds**: a 3-2-1 countdown, a start fanfare, a correct-answer chime, last-10-seconds ticks, and an end buzzer. All are generated in the browser with Web Audio, so there are no audio files.
- Puzzles are shuffled and don't repeat within a round
- **Modern animated UI**: a flowing WebGL aurora background, glass panels, an animated timer ring, pictures that fly in for each puzzle, popping hints, score bumps with emoji confetti, and animated setup and result screens. Built with React, [GSAP](https://gsap.com), [Lenis](https://lenis.darkroom.engineering) smooth scrolling and [React Bits](https://reactbits.dev) components. It respects the OS "reduce motion" setting.
- **No database and no `npm install` to run it**. The server uses only Node's built-in modules, games are kept in memory, and the built UI is committed in `public/`.

## Live on Tanzu Platform
https://rebuspuzzle.apps.west.tnz-field-epc.lvn.broadcom.net

Deploy with `cf push` (uses `manifest.yml` and the Node.js buildpack). Keep it at **1 instance**, because live games are held in that instance's memory.

## How to run
Needs Node.js 18 or newer:
```
node server.js        # or: npm start
```
Open http://localhost:8000 on the big screen (press **F11** for fullscreen). The terminal also prints a network address such as `http://192.168.1.20:8000`.

**Phone hosting on your own network:** the phone must be on the **same Wi-Fi** as the computer running the server. The QR code automatically uses the computer's network address instead of `localhost`. If your firewall asks, allow incoming connections for Node. Set `PUBLIC_URL=http://<address>:<port>` if the detected address is wrong, and `PORT` to change the port.

**No phone?** The on-screen buttons and keyboard shortcuts work without one. Just click **Begin Game** in the lobby.

The UI uses ES modules, so it must be served over HTTP. Double-clicking `public/index.html` won't work. Use `npm start`, or `python3 -m http.server -d public` for a static copy without the phone feature.

## How to play
1. Enter team names, choose **Easy** or **Advanced**, and click **Start Game**.
2. A **QR code** appears. The host scans it with their phone camera and sees the answer card. The big screen shows "Phone connected!"
3. Click **Begin Game** (or tap **Start the game** on the phone). After the 3-2-1 countdown and fanfare, three pictures appear and the 60 seconds begin.
4. Both teams try to work out the saying. The host reads the answer on the phone, and when a team says it first, taps that team's button. The point is added on the big screen and the answer flashes for about 2 seconds before the next puzzle.
5. If the teams are stuck, tap **💡 1**, **💡 2** or **💡 3** to post a hint on the big screen. Hints reset on every new puzzle. If nobody gets it, tap **Skip**. The phone also has **Pause / Resume**.
6. When time runs out, the winner is announced. **Play Again** keeps the same phone connection. Starting from the menu creates a new game and a new QR code.

Taps on the phone are tied to the puzzle that was on the card, so a late tap after a skip can't award a point to the wrong puzzle.

### Keyboard shortcuts
| Key | Action |
|---|---|
| `1` / `2` | Team 1 / Team 2 got it |
| `S` or `→` | Skip |
| `H` | Post the next hint |
| `R` | Reveal answer |
| `Space` | Pause / resume |

## Project structure
| File | Purpose |
|---|---|
| `server.js` | Static file server plus the relay between big screen and host phone (Server-Sent Events + POST) |
| `public/` | **Built UI** (generated by `npm run build`, committed so deploys need no build step) |
| `web/` | UI source: a Vite + React project |
| `web/src/App.jsx`, `styles.css` | Big-screen UI: setup, lobby/QR, game, result |
| `web/src/Host.jsx`, `host.css` | The host's phone page (answer index card and buttons) |
| `web/src/lib/engine.js` | Game logic: timer, scoring, hints, link to the host phone |
| `web/src/lib/puzzles.js` | All puzzles, as `[image1, image2, image3, answer]` |
| `web/src/lib/hints.js` | The hand-written meaning hint for each puzzle, and the code that builds hints 2 and 3 |
| `web/src/lib/qr.js`, `sound.js` | Dependency-free QR code generator; synthesised sound effects |
| `web/src/components/` | [React Bits](https://reactbits.dev) components used: Aurora, SplitText, ShinyText, SpotlightCard, CountUp, StarBorder |
| `test/e2e.mjs` | End-to-end test (see below) |
| `manifest.yml`, `package.json` | Tanzu / Cloud Foundry deployment |

## Working on the UI
The UI source lives in `web/`. After changing it, rebuild into `public/` and commit the result:
```
npm run build                      # installs web/ dependencies and builds into public/
```
For live reloading while you work, run `node server.js` in one terminal and `cd web && npm run dev` in another, then open the address Vite prints. It proxies the `/api` calls to the server on port 8000.

## Testing
`npm test` drives two headless Chrome pages (the big screen and a phone) through a full round: QR join, starting from the phone, scoring, hints, stale taps, pause, the result screen and Play Again. It needs Google Chrome and Node 22+. Useful variables:
```
BASE=https://your-app.example npm test    # test a deployed app instead of localhost:8000
SHOTS=./shots GPU=1 npm test              # save screenshots, with the WebGL background rendered
CHROME=/path/to/chrome npm test           # on Linux/Windows
```

## Credits
Animated components from [React Bits](https://reactbits.dev) by David Haz (MIT + Commons Clause license), animation by [GSAP](https://gsap.com), smooth scrolling by [Lenis](https://github.com/darkroomengineering/lenis), and the [Outfit](https://fonts.google.com/specimen/Outfit) font.
| `docs/` | Screenshots used in this README |

## Adding your own puzzles
Open `web/src/lib/puzzles.js` and add a line to the `easy` or `advanced` list:
```js
["🐟","💧","❌","Fish out of water"],
```
Use exactly 3 emoji, followed by the answer text. Then add a one-line meaning for it in `web/src/lib/hints.js`, under the same answer text, so hint 1 has something to say. Hints 2 and 3 are generated automatically. Then run `npm run build`.
