(() => {
  const $ = id => document.getElementById(id);
  const code = new URLSearchParams(location.search).get("c");
  let state = null, es = null, screenOnline = false, gone = false;

  function setStatus(text, good) {
    $("status").textContent = text;
    $("status").classList.toggle("good", !!good);
  }
  function toast(text) {
    const t = $("toast"); t.textContent = text; t.classList.remove("hidden");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), 2500);
  }

  function render() {
    const s = state;
    $("dot").classList.toggle("on", screenOnline);
    const playing = s && s.phase === "playing" && !s.locked && screenOnline;
    $("begin").classList.toggle("hidden", !(s && s.phase === "lobby"));
    $("begin").disabled = !screenOnline;
    if (!s) { setStatus(screenOnline ? "Waiting for the game to start…" : "Waiting for big screen…"); return; }

    $("n1").textContent = s.names[0]; $("n2").textContent = s.names[1];
    $("p1").textContent = s.scores[0]; $("p2").textContent = s.scores[1];
    $("team1").textContent = "✔ " + s.names[0];
    $("team2").textContent = "✔ " + s.names[1];
    $("clock").textContent = s.timeLeft;
    $("clock").classList.toggle("low", s.phase === "playing" && s.timeLeft <= 10);

    const card = $("card");
    if (s.puzzle) {
      card.classList.remove("idle");
      [...$("icons").children].forEach((el, i) => { el.textContent = s.puzzle.icons[i]; });
      $("ans").textContent = s.puzzle.answer;
      [...$("notes").children].forEach((el, i) => {
        el.lastChild.textContent = s.puzzle.hints[i];
        el.classList.toggle("posted", !!s.posted[i]);
      });
    } else {
      card.classList.add("idle");
      [...$("icons").children].forEach(el => { el.textContent = "?"; });
      $("ans").textContent = "—";
      [...$("notes").children].forEach(el => { el.lastChild.textContent = "…"; el.classList.remove("posted"); });
    }

    $("team1").disabled = $("team2").disabled = $("skip").disabled = !playing;
    [1, 2, 3].forEach(n => {
      const posted = !!(s.posted && s.posted[n - 1]);
      $("h" + n).disabled = !playing || posted;
      $("h" + n).textContent = (posted ? "✓ " : "💡 ") + n;
    });
    $("pause").disabled = !(screenOnline && (s.phase === "playing" || s.phase === "paused"));
    $("pause").textContent = s.phase === "paused" ? "▶ Resume" : "⏸ Pause";

    if (!screenOnline) setStatus("Big screen disconnected…");
    else if (s.phase === "lobby") setStatus("Connected! Tap Start when everyone is ready.", true);
    else if (s.phase === "countdown") setStatus("Get ready…");
    else if (s.phase === "paused") setStatus("⏸ Paused");
    else if (s.phase === "ended") setStatus(s.banner || "Game over", true);
    else if (s.phase === "idle") setStatus("Back at the menu — waiting for a new game…");
    else if (s.locked && s.banner) setStatus(s.banner, true);
    else setStatus("Tap the team that answers first!", true);
  }

  async function act(action) {
    if (navigator.vibrate) navigator.vibrate(30);
    // lock the answer buttons until the screen confirms a new state
    if (action.startsWith("hint")) $("h" + action.slice(4)).disabled = true;
    else if (action !== "pause" && action !== "begin") $("team1").disabled = $("team2").disabled = $("skip").disabled = true;
    try {
      const r = await fetch(`/api/host/${encodeURIComponent(code)}/action`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, seq: state ? state.seq : null })
      });
      if (r.status === 409) toast("Big screen is offline");
    } catch (e) { toast("Connection problem — retrying…"); render(); }
  }

  function showGone(msg) {
    gone = true;
    if (es) es.close();
    setStatus(msg);
    $("team1").disabled = $("team2").disabled = $("skip").disabled = $("pause").disabled = true;
    $("begin").classList.add("hidden");
  }

  function connect() {
    if (!code) return showGone("No game code — scan the QR code on the big screen.");
    es = new EventSource(`/api/host/${encodeURIComponent(code)}/stream`);
    es.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === "state") state = m.state;
      else if (m.type === "screen") screenOnline = m.online;
      else if (m.type === "closed") return showGone("This game has ended. Scan the new QR code to join the next one.");
      render();
    };
    es.onerror = () => {
      if (gone) return;
      if (es.readyState === EventSource.CLOSED) showGone("Game not found. Scan the QR code on the big screen again.");
      else setStatus("Reconnecting…");
    };
  }

  $("begin").onclick = () => act("begin");
  $("team1").onclick = () => act("team1");
  $("team2").onclick = () => act("team2");
  $("skip").onclick = () => act("skip");
  $("pause").onclick = () => act("pause");
  [1, 2, 3].forEach(n => { $("h" + n).onclick = () => act("hint" + n); });

  // keep the phone awake while hosting
  async function wake() { try { if (navigator.wakeLock) await navigator.wakeLock.request("screen"); } catch (e) { /* optional */ } }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") wake(); });
  wake(); connect();
})();
