(() => {
  const $ = id => document.getElementById(id);
  const ROUND_SECONDS = 60;
  let mode = "easy";
  let names = ["Team 1", "Team 2"];
  let scores = [0, 0];
  let deck = [], idx = 0;
  let timeLeft = ROUND_SECONDS, tick = null;
  let running = false, paused = false, locked = false;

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
    end() { [400, 300, 200].forEach((f, i) => beep(f, i * 0.3, 0.5, "sawtooth", 0.25)); }
  };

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
  function startGame() {
    audio();
    names = [$("name1").value.trim() || "Team 1", $("name2").value.trim() || "Team 2"];
    scores = [0, 0];
    deck = shuffle(window.PUZZLES[mode]); idx = 0;
    timeLeft = ROUND_SECONDS; running = false; paused = false; locked = true;
    $("tn1").textContent = names[0]; $("tn2").textContent = names[1];
    $("b1").textContent = names[0]; $("b2").textContent = names[1];
    updateScores(); renderTimer();
    $("i0").textContent = $("i1").textContent = $("i2").textContent = "❓";
    $("answer").textContent = "";
    show("game");
    countIn();
  }

  function countIn() {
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
          running = true; locked = false;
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
  }

  function onSecond() {
    if (paused) return;
    timeLeft--;
    renderTimer();
    if (timeLeft <= 10 && timeLeft > 0) sfx.tick();
    if (timeLeft <= 0) endGame();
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

  function next() { idx++; showPuzzle(); locked = false; }

  function correct(team) {
    if (!running || paused || locked) return;
    locked = true;
    scores[team]++; updateScores();
    const el = $("s" + (team + 1)); el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
    sfx.correct();
    $("answer").textContent = "✔ " + names[team] + ": " + deck[idx][3];
    $("answer").className = "answer good";
    setTimeout(() => { if (running) next(); }, 2200);
  }

  function skip() {
    if (!running || paused || locked) return;
    sfx.skip(); next();
  }

  function reveal() {
    if (!running || paused) return;
    $("answer").textContent = deck[idx][3];
    $("answer").className = "answer";
  }

  function togglePause() {
    if (!running) return;
    paused = !paused;
    $("pause").classList.toggle("hidden", !paused);
  }

  function endGame() {
    running = false; clearInterval(tick);
    sfx.end();
    $("winner").textContent = scores[0] === scores[1] ? "🤝 It's a tie!" :
      "🏆 " + names[scores[0] > scores[1] ? 0 : 1] + " wins!";
    $("f1").textContent = names[0] + ": " + scores[0];
    $("f2").textContent = names[1] + ": " + scores[1];
    setTimeout(() => show("result"), 1200);
  }

  // ---------- Wire up ----------
  $("startBtn").onclick = startGame;
  $("again").onclick = startGame;
  $("menu").onclick = () => show("setup");
  $("c1").onclick = () => correct(0);
  $("c2").onclick = () => correct(1);
  $("skip").onclick = skip;
  $("reveal").onclick = reveal;

  document.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === "1") correct(0);
    else if (k === "2") correct(1);
    else if (k === "s" || k === "arrowright") skip();
    else if (k === "r") reveal();
    else if (k === " ") { e.preventDefault(); togglePause(); }
  });
})();
