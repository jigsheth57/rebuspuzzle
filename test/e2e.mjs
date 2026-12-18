// End-to-end test: drives two headless Chrome pages (big screen + host phone) through a round.
//   node test/e2e.mjs                       # against http://localhost:8000
//   BASE=https://my.app node test/e2e.mjs   # against a deployed app
//   SHOTS=./out node test/e2e.mjs           # also save screenshots (add GPU=1 to render the WebGL background)
// Needs Node 22+ (global WebSocket) and Google Chrome (set CHROME=/path if not on macOS).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE = (process.env.BASE || "http://localhost:8000").replace(/\/$/, "");
const SHOTS = process.env.SHOTS;
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "rebus-e2e-"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// GPU=1 enables software WebGL so the animated Aurora background renders in screenshots.
const gpu = process.env.GPU ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : ["--disable-gpu"];
const chrome = spawn(CHROME, ["--headless=new", ...gpu, `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, "--no-first-run", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });

async function target(url) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/new?` + encodeURIComponent(url), { method: "PUT" }); if (r.ok) return await r.json(); } catch (e) { /* starting */ }
    await sleep(200);
  }
  throw new Error("Chrome did not start");
}

async function open(url, w, h, mobile) {
  const t = await target(url);
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r));
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile });
  const page = {
    async ev(expr) {
      const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails));
      return r.result.result.value;
    },
    async waitFor(expr, ms = 10000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { try { if (await page.ev(expr)) return true; } catch (e) { /* page loading */ } await sleep(200); }
      return false;
    },
    async shot(name) { // background tabs pause animations, so bring the page forward first
      if (!SHOTS) return;
      await send("Page.bringToFront"); await sleep(1600);
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.result.data, "base64"));
    },
    close() { ws.close(); }
  };
  return page;
}

let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!ok) fails++; };
const $ = id => `document.getElementById('${id}')`;

try {
  const screen = await open(BASE + "/", 1600, 900);
  await screen.waitFor(`document.readyState==='complete' && !!${$("startBtn")}`);
  await screen.shot("setup.png");
  await screen.ev(`${$("startBtn")}.click()`);
  await screen.waitFor(`!!document.querySelector('#qr svg')`);
  check("lobby opens with QR", await screen.ev(`!${$("lobby")}.classList.contains('hidden') && !!document.querySelector('#qr svg')`));
  const hostUrl = await screen.ev(`${$("lobbyUrl")}.textContent`);
  console.log("hostUrl", hostUrl);
  await screen.shot("lobby-empty.png");
  if (SHOTS) {
    fs.writeFileSync(path.join(SHOTS, "qr-live.html"),
      `<body style="margin:0;background:#fff"><div style="width:600px;height:600px">${await screen.ev(`${$("qr")}.innerHTML`)}</div>`);
    fs.writeFileSync(path.join(SHOTS, "hosturl.txt"), hostUrl);
  }

  const phone = await open(hostUrl, 390, 844, true);
  await phone.waitFor(`!!${$("begin")} && !${$("begin")}.classList.contains('hidden')`);
  await screen.waitFor(`${$("hostStatus")}.textContent.includes('connected')`);
  check("screen sees phone connected", (await screen.ev(`${$("hostStatus")}.textContent`)).includes("connected"));
  check("phone shows start button in lobby", await phone.ev(`!${$("begin")}.classList.contains('hidden') && !${$("begin")}.disabled`));
  await screen.shot("lobby-connected.png");
  await phone.shot("phone-lobby.png");

  await phone.ev(`${$("begin")}.click()`);
  await sleep(5300);
  check("phone started the game", await screen.ev(`${$("countin")}.classList.contains('hidden')`));
  const ansPhone = await phone.ev(`${$("ans")}.textContent`);
  const iconsPhone = await phone.ev(`[...${$("icons")}.children].map(e=>e.textContent).join('')`);
  const iconsScreen = await screen.ev(`['i0','i1','i2'].map(i=>document.getElementById(i).textContent).join('')`);
  check("phone card shows answer", ansPhone.length > 2 && ansPhone !== "—", ansPhone);
  check("phone icons match screen", iconsPhone === iconsScreen, iconsPhone);
  check("answer NOT on big screen", (await screen.ev(`${$("answer")}.textContent`)) === "");
  check("phone buttons enabled", await phone.ev(`!${$("team1")}.disabled`));
  await phone.shot("phone-playing.png");
  await screen.shot("screen-playing.png");

  await phone.ev(`${$("team1")}.click()`);
  await sleep(700);
  check("team1 point awarded on screen", (await screen.ev(`${$("s1")}.textContent`)) === "1");
  check("screen flashes answer", (await screen.ev(`${$("answer")}.textContent`)).startsWith("✔"));
  check("phone locked after point", await phone.ev(`${$("team1")}.disabled`));
  await sleep(2600);
  const ans2 = await phone.ev(`${$("ans")}.textContent`);
  check("next puzzle reached phone", ans2 !== ansPhone, ans2);

  // ---- hints ----
  const notes = await phone.ev(`[...document.querySelectorAll('#notes .note span')].map(e=>e.textContent)`);
  check("phone card lists 3 hints", notes.length === 3 && notes.every(t => t.length > 3), JSON.stringify(notes));
  check("no hints on big screen yet", await screen.ev(`[...document.querySelectorAll('#hints .hint')].every(e=>e.classList.contains('hidden'))`));
  check("hint buttons enabled", await phone.ev(`['h1','h2','h3'].every(i=>!document.getElementById(i).disabled)`));
  await phone.ev(`${$("h1")}.click()`);
  await sleep(700);
  const shown1 = await screen.ev(`[...document.querySelectorAll('#hints .hint')].filter(e=>!e.classList.contains('hidden')).map(e=>e.textContent)`);
  check("hint 1 shows on big screen", shown1.length === 1 && shown1[0].includes(notes[0]), shown1[0]);
  check("phone marks hint 1 posted", await phone.ev(`${$("h1")}.disabled && ${$("h1")}.textContent.includes('✓') && document.querySelector('#notes .note').classList.contains('posted')`));
  await phone.ev(`${$("h3")}.click()`); await sleep(500);
  await phone.ev(`${$("h2")}.click()`); await sleep(700);
  const shown3 = await screen.ev(`[...document.querySelectorAll('#hints .hint')].map(e=>e.classList.contains('hidden')?'':e.textContent)`);
  check("all 3 hints on big screen, in order", shown3.every((t, i) => t.includes(notes[i])), JSON.stringify(shown3));
  await screen.shot("screen-hints.png");
  await phone.shot("phone-hints.png");
  await sleep(2000);

  // stale tap (wrong seq) must be ignored; invalid action rejected
  const code = new URL(hostUrl).searchParams.get("c");
  await screen.ev(`fetch('/api/host/${code}/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'team2',seq:1})})`);
  await sleep(500);
  check("stale tap ignored", (await screen.ev(`${$("s2")}.textContent`)) === "0");
  const bad = await screen.ev(`fetch('/api/host/${code}/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'hack'})}).then(r=>r.status)`);
  check("invalid action rejected", bad === 400, String(bad));

  await phone.ev(`${$("team2")}.click()`);
  await sleep(700);
  check("team2 point awarded", (await screen.ev(`${$("s2")}.textContent`)) === "1");
  await screen.shot("screen-point.png");
  await sleep(2600);
  check("hints cleared on new puzzle", await screen.ev(`[...document.querySelectorAll('#hints .hint')].every(e=>e.classList.contains('hidden'))`));
  await phone.ev(`${$("skip")}.click()`);
  await sleep(700);
  check("skip changes puzzle", (await phone.ev(`${$("ans")}.textContent`)) !== ans2);
  await phone.ev(`${$("pause")}.click()`); await sleep(600);
  check("pause from phone", !(await screen.ev(`${$("pause")}.classList.contains('hidden')`)));
  await phone.ev(`${$("pause")}.click()`); await sleep(600);
  check("resume from phone", await screen.ev(`${$("pause")}.classList.contains('hidden')`));
  check("host pill shows connected", (await screen.ev(`${$("hostPill")}.textContent`)).includes("connected"));
  const spoof = await phone.ev(`fetch('/api/screen/${code}/state?key=nope',{method:'POST',body:'{"rev":99999}'}).then(r=>r.status)`);
  check("screen endpoint rejects bad key", spoof === 403, String(spoof));

  // keyboard shortcut + finish the round quickly to see the result screen
  await screen.ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'h'}))`);
  await sleep(400);
  check("H key posts a hint on screen", await screen.ev(`[...document.querySelectorAll('#hints .hint')].some(e=>!e.classList.contains('hidden'))`));
  await screen.waitFor(`!!${$("result")}`, 70000);
  check("result screen appears at 0:00", await screen.ev(`!!${$("result")}`));
  await screen.shot("result.png");
  check("result shows a winner", (await screen.ev(`document.querySelector('.winner').textContent`)).length > 3);
  await screen.ev(`${$("again")}.click()`);
  await sleep(5500);
  check("play again skips lobby (phone still connected)", await screen.ev(`${$("lobby")}.classList.contains('hidden') && ${$("s1")}.textContent==='0'`));
  screen.close(); phone.close();
} catch (e) { console.log("ERROR", e.message); fails++; }
chrome.kill();
fs.rmSync(profile, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
