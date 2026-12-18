# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A two-team rebus puzzle party game (3 emoji → a classic English idiom, 60-second round). A big screen runs the game; the host's phone joins by QR code, sees the answer on an "index card", and awards points / posts hints. Deployed to Tanzu Platform (Cloud Foundry) and also run locally.

## Commands

```
npm start                 # node server.js → http://localhost:8000 (PORT env overrides)
npm run build             # installs web/ deps and builds the UI into public/
npm test                  # end-to-end test; needs the server already running, Chrome, Node 22+
cd web && npm run dev     # Vite dev server; proxies /api to localhost:8000 (run `npm start` too)
cf push                   # deploy using manifest.yml (needs the Broadcom VPN; org jsheth-org / space game-demo)
```

There is no linter and no unit-test suite. `test/e2e.mjs` is one script (not individually selectable); env vars: `BASE=<url>` to test a deployed app, `SHOTS=<dir>` to save screenshots, `GPU=1` to render the WebGL background in them, `CHROME=<path>` off macOS.

## Architecture

**Two package.json files, on purpose.** The root has *zero dependencies* (`server.js` uses only Node built-ins) so `cf push` needs no registry access. The UI source is a Vite + React project in `web/` with its own dependencies. **`public/` is build output that is committed** — never edit it by hand; change `web/src` and run `npm run build`, then commit `public/` too. `.cfignore` keeps `web/` and `test/` out of the Cloud Foundry upload.

**The big screen is the source of truth; the server is a dumb relay.** `server.js` holds in-memory sessions and forwards messages over Server-Sent Events + POST (no WebSockets, no database):
- Screen: `POST /api/session` → `{code, key, hostUrl}` (the QR encodes `hostUrl`); `GET /api/screen/:code/stream?key=` receives host actions; `POST /api/screen/:code/state?key=` pushes the full game state (ordered by an integer `rev`).
- Phone: `GET /api/host/:code/stream` receives state; `POST /api/host/:code/action` sends `{action, seq}`.
- The `key` authenticates the screen; the host only knows `code`. Sessions are single-instance memory — keep `instances: 1` in `manifest.yml`.

**Game logic lives in `web/src/lib/engine.js`**, a plain class singleton (timer, scoring, hints, phone link). React reads it via `useSyncExternalStore` (`web/src/hooks.js`). `publish()` sends the state the phone renders; `onHostAction()` applies phone taps. `seq` increments per puzzle and any `team1/team2/skip/hintN` action with a stale `seq` is ignored — this is what stops a late tap scoring the wrong puzzle.

**Adding a host action touches three places:** the `HOST_ACTIONS` whitelist in `server.js`, `Engine.onHostAction`, and a button in `web/src/Host.jsx`.

**Join URL:** `baseUrl()` in `server.js` swaps `localhost` for the machine's LAN IP so a phone on the same Wi-Fi can reach it; it honors `x-forwarded-proto` behind the CF router, and `PUBLIC_URL` overrides everything.

**Phases:** `idle → lobby (QR) → countdown → playing ⇄ paused → ended`; "Start Game" from the menu makes a fresh session/QR, "Play Again" reuses it. With no server reachable the engine runs standalone (`newSession` returns false).

## Content

- Puzzles: `web/src/lib/puzzles.js`, `[emoji, emoji, emoji, answer]`, exactly 3 emoji.
- Hints: `web/src/lib/hints.js`. Hint 1 is a hand-written meaning in `HINT_MEANINGS`, **keyed by the exact answer string** — every puzzle needs an entry (a missing one silently falls back to a generic line). Hints 2 and 3 are generated from the answer.

## Things that will bite you

- `test/e2e.mjs` finds elements by **id** (`startBtn`, `lobby`, `qr`, `s1`/`s2`, `hints`, `pause`, phone's `h1`–`h3`, …) and by `hidden` class toggles, so overlays/hints are always mounted and hidden with a class rather than conditionally rendered. Preserve ids and that pattern when restyling.
- `web/src/components/` holds React Bits components copied from the registry. Don't write or "fix" them from memory; refetch with the `react-bits` skill (JS-CSS variant is used).
- `web/src/lib/qr.js` is a hand-written QR encoder (byte mode, level M, versions 1–10, max ~213 bytes). It was verified by decoding with macOS Vision; re-verify if you change it, and keep join URLs short.
- Lenis is driven only from GSAP's ticker (`useSmoothScroll`); don't add `autoRaf` or a second driver.
- Browsers pause GSAP/CSS animations in background tabs, so screenshot code brings the page to front first, and animations avoid ending in an invisible state.
- Emoji rendering varies by OS; puzzles/layout were checked with Apple emoji only.
