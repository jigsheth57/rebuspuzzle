// Game engine: timer, scoring, hints and the link to the host's phone.
// A plain class so the logic is independent of React; components subscribe with
// useSyncExternalStore (see useEngine in ../hooks.js).
import { PUZZLES } from "./puzzles.js";
import { buildHints } from "./hints.js";
import { sfx, unlockAudio } from "./sound.js";

export const ROUND_SECONDS = 60;
const NO_HINTS = [false, false, false];

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Engine {
  s = {
    view: "setup",            // setup | game | result
    phase: "idle",            // idle | lobby | countdown | playing | paused | ended
    mode: "easy",
    names: ["Team 1", "Team 2"],
    scores: [0, 0],
    timeLeft: ROUND_SECONDS,
    icons: ["❓", "❓", "❓"],
    hints: [],
    posted: NO_HINTS,
    locked: false,
    paused: false,
    banner: "",
    answer: "",               // text shown instead of hints (after a point or "Answer")
    answerGood: false,
    count: null,              // 3, 2, 1, "GO!" or null
    seq: 0,                   // increments per puzzle; guards against stale phone taps
    pointEvent: null,         // { team, n } so the UI can celebrate
    hostCount: 0, hostUrl: "", hasSession: false,
    winner: ""
  };
  listeners = new Set();
  deck = []; idx = 0; rev = 0;
  tick = null; running = false;
  sess = null; es = null;

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", () => {
        if (this.sess) navigator.sendBeacon(`/api/screen/${this.sess.code}/close?key=${this.sess.key}`);
      });
    }
  }

  subscribe = fn => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getSnapshot = () => this.s;
  set(patch) { this.s = { ...this.s, ...patch }; this.listeners.forEach(f => f()); }

  // ---------- phone host link ----------
  publish() {
    if (!this.sess) return;
    const s = this.s, p = this.deck[this.idx];
    const showP = p && (s.phase === "playing" || s.phase === "paused");
    const state = {
      rev: ++this.rev, phase: s.phase, timeLeft: s.timeLeft, names: s.names, scores: s.scores,
      seq: s.seq, locked: s.locked, banner: s.banner, mode: s.mode, posted: s.posted,
      puzzle: showP ? { icons: p.slice(0, 3), answer: p[3], hints: s.hints } : null
    };
    fetch(`/api/screen/${this.sess.code}/state?key=${this.sess.key}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state)
    }).catch(() => {});
  }

  closeSession() {
    if (this.es) { this.es.close(); this.es = null; }
    if (this.sess) {
      fetch(`/api/screen/${this.sess.code}/close?key=${this.sess.key}`, { method: "POST" }).catch(() => {});
      this.sess = null;
    }
    this.set({ hostCount: 0, hasSession: false, hostUrl: "" });
  }

  // Creates a fresh session (new QR code). Resolves false when no server is available,
  // so the game still works standalone with the on-screen buttons.
  async newSession() {
    this.closeSession();
    try {
      const r = await fetch("/api/session", { method: "POST" });
      if (!r.ok) throw new Error("no session");
      this.sess = await r.json();
    } catch (e) { this.sess = null; return false; }
    this.es = new EventSource(`/api/screen/${this.sess.code}/stream?key=${this.sess.key}`);
    this.es.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === "hosts") {
        if (m.count > this.s.hostCount) sfx.join();
        this.set({ hostCount: m.count }); this.publish();
      } else if (m.type === "action") this.onHostAction(m);
    };
    this.set({ hasSession: true, hostUrl: this.sess.hostUrl });
    return true;
  }

  onHostAction(m) {
    if (m.action === "begin") return this.beginCountIn();
    if (m.action === "pause") return this.togglePause();
    if (m.seq !== this.s.seq) return this.publish(); // tap meant for an older puzzle
    if (/^hint[123]$/.test(m.action)) this.postHint(Number(m.action.slice(4)) - 1);
    else if (m.action === "team1") this.correct(0);
    else if (m.action === "team2") this.correct(1);
    else if (m.action === "skip") this.skip();
  }

  // ---------- game flow ----------
  // fresh = true for "Start Game" from the menu (new QR code); false for "Play Again".
  startGame = async ({ mode, names, fresh }) => {
    unlockAudio();
    clearInterval(this.tick); this.running = false;
    this.deck = shuffle(PUZZLES[mode]); this.idx = 0;
    this.set({
      view: "game", phase: "idle", mode, names, scores: [0, 0], timeLeft: ROUND_SECONDS,
      icons: ["❓", "❓", "❓"], hints: [], posted: NO_HINTS, locked: true, paused: false,
      banner: "", answer: "", answerGood: false, count: null, winner: "", pointEvent: null
    });
    if (fresh) await this.newSession();
    if (this.sess && this.s.hostCount === 0) this.openLobby();
    else this.beginCountIn();
  };

  openLobby() { this.set({ phase: "lobby" }); this.publish(); }

  beginCountIn = () => {
    const p = this.s.phase;
    if (p !== "lobby" && p !== "idle" && p !== "ended") return;
    this.set({ phase: "countdown" }); this.publish();
    unlockAudio();
    let n = 3;
    this.set({ count: n }); sfx.count();
    const t = setInterval(() => {
      n--;
      if (n > 0) { this.set({ count: n }); sfx.count(); return; }
      clearInterval(t);
      this.set({ count: "GO!" }); sfx.start();
      setTimeout(() => {
        this.running = true;
        this.set({ count: null, locked: false, phase: "playing" });
        this.showPuzzle();
        this.tick = setInterval(this.onSecond, 1000);
      }, 700);
    }, 1000);
  };

  showPuzzle() {
    if (this.idx >= this.deck.length) { this.deck = shuffle(PUZZLES[this.s.mode]); this.idx = 0; }
    const p = this.deck[this.idx];
    this.set({
      icons: p.slice(0, 3), answer: "", answerGood: false, hints: buildHints(p[3]),
      posted: NO_HINTS, seq: this.s.seq + 1, banner: ""
    });
    this.publish();
  }

  onSecond = () => {
    if (this.s.paused) return;
    const timeLeft = this.s.timeLeft - 1;
    this.set({ timeLeft });
    if (timeLeft <= 10 && timeLeft > 0) sfx.tick();
    if (timeLeft <= 0) this.endGame(); else this.publish();
  };

  next() { this.idx++; this.set({ locked: false }); this.showPuzzle(); }

  correct = team => {
    const s = this.s;
    if (!this.running || s.paused || s.locked) return;
    const scores = [...s.scores]; scores[team]++;
    sfx.correct();
    this.set({
      scores, locked: true, answer: "✔ " + s.names[team] + ": " + this.deck[this.idx][3], answerGood: true,
      banner: "✔ " + s.names[team] + " +1", pointEvent: { team, n: (s.pointEvent?.n || 0) + 1 }
    });
    this.publish();
    setTimeout(() => { if (this.running) this.next(); }, 2200);
  };

  skip = () => {
    if (!this.running || this.s.paused || this.s.locked) return;
    sfx.skip(); this.next();
  };

  reveal = () => {
    if (!this.running || this.s.paused) return;
    this.set({ answer: this.deck[this.idx][3], answerGood: false });
  };

  postHint = i => {
    const s = this.s;
    if (!this.running || s.paused || s.locked || s.posted[i]) return;
    const posted = [...s.posted]; posted[i] = true;
    sfx.hint(); this.set({ posted }); this.publish();
  };
  postNextHint = () => { const i = this.s.posted.indexOf(false); if (i >= 0) this.postHint(i); };

  togglePause = () => {
    if (!this.running) return;
    const paused = !this.s.paused;
    this.set({ paused, phase: paused ? "paused" : "playing" });
    this.publish();
  };

  endGame() {
    this.running = false; clearInterval(this.tick);
    sfx.end();
    const { scores, names } = this.s;
    const winner = scores[0] === scores[1] ? "It's a tie!" : names[scores[0] > scores[1] ? 0 : 1] + " wins!";
    this.set({ phase: "ended", banner: (scores[0] === scores[1] ? "🤝 " : "🏆 ") + winner, winner, timeLeft: 0 });
    this.publish();
    setTimeout(() => this.set({ view: "result" }), 1200);
  }

  toMenu = () => { this.set({ phase: "idle", view: "setup" }); this.publish(); };
}

export const engine = new Engine();
