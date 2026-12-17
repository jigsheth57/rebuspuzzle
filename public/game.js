(() => {
  const $ = id => document.getElementById(id);
  const ROUND_SECONDS = 60;
  let mode = "easy";
  let names = ["Team 1", "Team 2"];
  let scores = [0, 0];
  let deck = [], idx = 0;
  let timeLeft = ROUND_SECONDS, tick = null;
  let running = false, paused = false, locked = false;

  // phone-host link
  let phase = "idle";          // idle | lobby | countdown | playing | paused | ended
  let seq = 0;                 // increments with every new puzzle (guards against stale taps)
  let rev = 0;                 // increments with every published state
  let banner = "";
  let hints = [], posted = [false, false, false];
  let sess = null, es = null, hostCount = 0;

  // ---------- Sound (Web Audio, no files needed) ----------
  let ctx;
  function audio() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function beep(freq, start, dur, type = "square", vol = 0.2) {
    const c = audio(), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    const t = c.currentTime + start;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  const sfx = {
    count() { beep(660, 0, 0.25); },
    start() { // fanfare
      [523, 659, 784, 1047].forEach((f, i) => beep(f, i * 0.13, 0.25, "triangle", 0.3));
      beep(1047, 0.55, 0.7, "triangle", 0.3); beep(784, 0.55, 0.7, "sine", 0.2);
    },
    correct() { beep(784, 0, 0.12, "triangle", 0.3); beep(1175, 0.12, 0.3, "triangle", 0.3); },
    skip() { beep(300, 0, 0.15, "sawtooth", 0.12); },
    tick() { beep(900, 0, 0.06, "square", 0.12); },
    hint() { beep(988, 0, 0.1, "sine", 0.28); beep(1318, 0.09, 0.22, "sine", 0.28); },
    join() { beep(880, 0, 0.1, "sine", 0.25); beep(1320, 0.1, 0.2, "sine", 0.25); },
    end() { [400, 300, 200].forEach((f, i) => beep(f, i * 0.3, 0.5, "sawtooth", 0.25)); }
  };

  // ---------- Phone host link ----------
  function publish() {
    if (!sess) return;
    const p = deck[idx];
    const showP = p && (phase === "playing" || phase === "paused");
    const state = {
      rev: ++rev, phase, timeLeft, names, scores, seq, locked, banner, mode, posted,
      puzzle: showP ? { icons: p.slice(0, 3), answer: p[3], hints } : null
    };
    fetch(`/api/screen/${sess.code}/state?key=${sess.key}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state)
    }).catch(() => {});
  }

  function closeSession() {
    if (es) { es.close(); es = null; }
    if (sess) {
      fetch(`/api/screen/${sess.code}/close?key=${sess.key}`, { method: "POST" }).catch(() => {});
      sess = null;
    }
    hostCount = 0;
  }

  // Creates a fresh session (new QR code). Resolves false when no server is available
  // (e.g. index.html opened straight from disk) so the game still works standalone.
  async function newSession() {
    closeSession();
    try {
      const r = await fetch("/api/session", { method: "POST" });
      if (!r.ok) throw new Error("no session");
      sess = await r.json();
    } catch (e) { sess = null; updateHostUi(); return false; }
    es = new EventSource(`/api/screen/${sess.code}/stream?key=${sess.key}`);
    es.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === "hosts") {
        if (m.count > hostCount) sfx.join();
        hostCount = m.count; updateHostUi(); publish();
      } else if (m.type === "action") onHostAction(m);
    };
    updateHostUi();
    return true;
  }

  function updateHostUi() {
    const ok = hostCount > 0;
    $("hostStatus").textContent = ok ? "✅ Phone connected!" : "⏳ Waiting for phone…";
    $("hostStatus").classList.toggle("ok", ok);
    const pill = $("hostPill");
    pill.classList.toggle("hidden", !sess);
    pill.textContent = ok ? "📱 Host phone connected" : "📱 No host phone";
    pill.classList.toggle("off", !ok);
  }

  function onHostAction(m) {
    if (m.action === "begin") { beginCountIn(); return; }
    if (m.action === "pause") { togglePause(); return; }
    if (m.seq !== seq) { publish(); return; } // tap meant for an older puzzle: ignore
    if (/^hint[123]$/.test(m.action)) postHint(Number(m.action.slice(4)) - 1);
    else if (m.action === "team1") correct(0);
    else if (m.action === "team2") correct(1);
    else if (m.action === "skip") skip();
  }

  // ---------- Setup ----------
  function selectMode(m) {
    mode = m;
    document.querySelectorAll(".mode").forEach(b => b.classList.toggle("sel", b.dataset.mode === m));
  }
  document.querySelectorAll(".mode").forEach(b => b.onclick = () => selectMode(b.dataset.mode));
  selectMode("easy");

  function show(id) {
    ["setup", "game", "result"].forEach(s => $(s).classList.toggle("hidden", s !== id));
  }

  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- Game flow ----------
  // fresh = true for "Start Game" from the menu (new QR code); false for "Play Again".
  async function startGame(fresh) {
    audio();
    names = [$("name1").value.trim() || "Team 1", $("name2").value.trim() || "Team 2"];
    scores = [0, 0]; hints = []; posted = [false, false, false]; renderHints();
    deck = shuffle(window.PUZZLES[mode]); idx = 0;
    timeLeft = ROUND_SECONDS; running = false; paused = false; locked = true; banner = "";
    $("tn1").textContent = names[0]; $("tn2").textContent = names[1];
    $("b1").textContent = names[0]; $("b2").textContent = names[1];
    updateScores(); renderTimer();
    $("i0").textContent = $("i1").textContent = $("i2").textContent = "❓";
    $("answer").textContent = ""; $("answer").className = "answer";
    show("game");
    if (fresh) await newSession();
    if (sess && hostCount === 0) openLobby();
    else beginCountIn();
  }

  function openLobby() {
    phase = "lobby";
    $("qr").innerHTML = window.makeQR(sess.hostUrl);
    $("lobbyUrl").textContent = sess.hostUrl;
    updateHostUi();
    $("lobby").classList.remove("hidden");
    publish();
  }

  function beginCountIn() {
    if (phase !== "lobby" && phase !== "idle" && phase !== "ended") return;
    $("lobby").classList.add("hidden");
    phase = "countdown"; publish();
    countIn();
  }

  function countIn() {
    audio();
    $("countin").classList.remove("hidden");
    let n = 3;
    $("countnum").textContent = n; sfx.count();
    const t = setInterval(() => {
      n--;
      if (n > 0) { $("countnum").textContent = n; sfx.count(); }
      else {
        clearInterval(t);
        $("countnum").textContent = "GO!"; sfx.start();
        setTimeout(() => {
          $("countin").classList.add("hidden");
          running = true; locked = false; phase = "playing";
          showPuzzle();
          tick = setInterval(onSecond, 1000);
        }, 700);
      }
    }, 1000);
  }

  function showPuzzle() {
    if (idx >= deck.length) { deck = shuffle(window.PUZZLES[mode]); idx = 0; }
    const p = deck[idx];
    for (let i = 0; i < 3; i++) $("i" + i).textContent = p[i];
    $("answer").textContent = ""; $("answer").className = "answer";
    hints = window.buildHints(p[3]); posted = [false, false, false]; renderHints();
    seq++; banner = "";
    publish();
  }

  function onSecond() {
    if (paused) return;
    timeLeft--;
    renderTimer();
    if (timeLeft <= 10 && timeLeft > 0) sfx.tick();
    if (timeLeft <= 0) endGame(); else publish();
  }

  function renderTimer() {
    const t = $("timer");
    t.textContent = timeLeft;
    t.classList.toggle("low", timeLeft <= 10 && timeLeft > 0);
    $("barFill").style.width = (timeLeft / ROUND_SECONDS * 100) + "%";
  }

  function updateScores() {
    $("s1").textContent = scores[0]; $("s2").textContent = scores[1];
  }

  function next() { idx++; locked = false; showPuzzle(); }

  function correct(team) {
    if (!running || paused || locked) return;
    locked = true;
    scores[team]++; updateScores();
    const el = $("s" + (team + 1)); el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
    sfx.correct();
    $("answer").textContent = "✔ " + names[team] + ": " + deck[idx][3];
    $("answer").className = "answer good";
    banner = "✔ " + names[team] + " +1";
    publish();
    setTimeout(() => { if (running) next(); }, 2200);
  }

  function skip() {
    if (!running || paused || locked) return;
    sfx.skip(); next();
  }

  function renderHints() {
    [...$("hints").children].forEach((el, i) => {
      el.classList.toggle("hidden", !posted[i]);
      if (posted[i]) { el.textContent = ""; const b = document.createElement("b"); b.textContent = "💡 Hint " + (i + 1) + ":  "; el.append(b, hints[i]); }
    });
    $("hint").disabled = posted.every(Boolean);
  }

  function postHint(i) {
    if (!running || paused || locked || posted[i]) return;
    posted[i] = true; sfx.hint(); renderHints(); publish();
  }

  function reveal() {
    if (!running || paused) return;
    $("answer").textContent = deck[idx][3];
    $("answer").className = "answer";
  }

  function togglePause() {
    if (!running) return;
    paused = !paused;
    phase = paused ? "paused" : "playing";
    $("pause").classList.toggle("hidden", !paused);
    publish();
  }

  function endGame() {
    running = false; clearInterval(tick);
    sfx.end();
    const msg = scores[0] === scores[1] ? "🤝 It's a tie!" :
      "🏆 " + names[scores[0] > scores[1] ? 0 : 1] + " wins!";
    $("winner").textContent = msg;
    $("f1").textContent = names[0] + ": " + scores[0];
    $("f2").textContent = names[1] + ": " + scores[1];
    phase = "ended"; banner = msg; timeLeft = 0; publish();
    setTimeout(() => show("result"), 1200);
  }

  // ---------- Wire up ----------
  $("startBtn").onclick = () => startGame(true);
  $("again").onclick = () => startGame(false);
  $("menu").onclick = () => { phase = "idle"; publish(); show("setup"); };
  $("beginBtn").onclick = beginCountIn;
  $("c1").onclick = () => correct(0);
  $("c2").onclick = () => correct(1);
  $("skip").onclick = skip;
  $("reveal").onclick = reveal;
  $("hint").onclick = () => { const i = posted.indexOf(false); if (i >= 0) postHint(i); };
  window.addEventListener("pagehide", () => {
    if (sess) navigator.sendBeacon(`/api/screen/${sess.code}/close?key=${sess.key}`);
  });

  document.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === "1") correct(0);
    else if (k === "2") correct(1);
    else if (k === "s" || k === "arrowright") skip();
    else if (k === "h") { const i = posted.indexOf(false); if (i >= 0) postHint(i); }
    else if (k === "r") reveal();
    else if (k === " ") { e.preventDefault(); togglePause(); }
  });
})();
