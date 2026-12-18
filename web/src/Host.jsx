import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import ShinyText from "./components/ShinyText.jsx";
import StarBorder from "./components/StarBorder.jsx";
import { motionOK, useSmoothScroll } from "./hooks.js";

gsap.registerPlugin(useGSAP);

const code = new URLSearchParams(location.search).get("c");

function press(e) {
  if (motionOK()) gsap.fromTo(e.currentTarget, { scale: 0.93 }, { scale: 1, duration: 0.45, ease: "back.out(3)" });
}

function Points({ id, value }) {
  const el = useRef(null), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (motionOK()) gsap.fromTo(el.current, { scale: 1.6 }, { scale: 1, duration: 0.7, ease: "elastic.out(1, 0.45)" });
  }, [value]);
  return <div className="p" id={id} ref={el}>{value}</div>;
}

export default function Host() {
  const [state, setState] = useState(null);
  const [screenOnline, setOnline] = useState(false);
  const [gone, setGone] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const [lock, setLock] = useState(false);          // answer buttons wait for the screen to confirm
  const [pendingHints, setPendingHints] = useState({});
  const [toast, setToast] = useState("");
  const card = useRef(null);
  useSmoothScroll();

  useEffect(() => {
    if (!code) { setGone("No game code — scan the QR code on the big screen."); return; }
    const es = new EventSource(`/api/host/${encodeURIComponent(code)}/stream`);
    es.onmessage = ev => {
      const m = JSON.parse(ev.data);
      setReconnecting(false);
      if (m.type === "state") { setState(m.state); setLock(false); setPendingHints({}); }
      else if (m.type === "screen") setOnline(m.online);
      else if (m.type === "closed") { es.close(); setGone("This game has ended. Scan the new QR code to join the next one."); }
    };
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) { setGone("Game not found. Scan the QR code on the big screen again."); }
      else setReconnecting(true);
    };
    return () => es.close();
  }, []);

  // keep the phone awake while hosting
  useEffect(() => {
    const wake = async () => { try { if (navigator.wakeLock) await navigator.wakeLock.request("screen"); } catch (e) { /* optional */ } };
    const onVis = () => { if (document.visibilityState === "visible") wake(); };
    document.addEventListener("visibilitychange", onVis); wake();
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 2500); return () => clearTimeout(t); } }, [toast]);

  // the index card flips in for every new puzzle
  useGSAP(() => {
    if (!card.current) return;
    if (!motionOK() || !state || !state.puzzle) { gsap.set(card.current, { rotation: -0.8 }); return; }
    gsap.fromTo(card.current, { rotationX: -75, y: -30, opacity: 0, rotation: -0.8, transformPerspective: 700, transformOrigin: "50% 0%" },
      { rotationX: 0, y: 0, opacity: 1, rotation: -0.8, duration: 0.7, ease: "back.out(1.5)", clearProps: "opacity" });
  }, { dependencies: [state && state.seq, !!(state && state.puzzle)] });

  async function act(action) {
    if (navigator.vibrate) navigator.vibrate(30);
    if (action.startsWith("hint")) setPendingHints(p => ({ ...p, [action]: true }));
    else if (action !== "pause" && action !== "begin") setLock(true);
    try {
      const r = await fetch(`/api/host/${encodeURIComponent(code)}/action`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, seq: state ? state.seq : null })
      });
      if (r.status === 409) setToast("Big screen is offline");
    } catch (e) { setToast("Connection problem — retrying…"); setLock(false); setPendingHints({}); }
  }
  const tap = (action) => e => { press(e); act(action); };

  const s = state;
  const phase = s ? s.phase : null;
  const playing = !!s && phase === "playing" && !s.locked && screenOnline && !lock && !gone;
  const names = s ? s.names : ["Team 1", "Team 2"];
  const scores = s ? s.scores : [0, 0];
  const posted = (s && s.posted) || [false, false, false];

  let status = "", good = false, waiting = false;
  if (gone) status = gone;
  else if (!s) { status = screenOnline ? "Waiting for the game to start…" : "Waiting for big screen…"; waiting = true; }
  else if (!screenOnline) { status = "Big screen disconnected…"; waiting = true; }
  else if (reconnecting) { status = "Reconnecting…"; waiting = true; }
  else if (phase === "lobby") { status = "Connected! Tap Start when everyone is ready."; good = true; }
  else if (phase === "countdown") { status = "Get ready…"; waiting = true; }
  else if (phase === "paused") status = "⏸ Paused";
  else if (phase === "ended") { status = s.banner || "Game over"; good = true; }
  else if (phase === "idle") { status = "Back at the menu — waiting for a new game…"; waiting = true; }
  else if (s.locked && s.banner) { status = s.banner; good = true; }
  else { status = "Tap the team that answers first!"; good = true; }

  const pz = s && s.puzzle;
  return (
    <div className="host">
      <div className="top">
        <div className="tm t1"><div className="n" id="n1">{names[0]}</div><Points id="p1" value={scores[0]} /></div>
        <div className={"clock" + (phase === "playing" && s.timeLeft <= 10 ? " low" : "")} id="clock">{s ? s.timeLeft : 60}</div>
        <div className="tm t2"><div className="n" id="n2">{names[1]}</div><Points id="p2" value={scores[1]} /></div>
      </div>

      <div className={"status" + (good ? " good" : "")} id="status">
        {waiting ? <ShinyText text={status} color="#c9a227" shineColor="#fff3b0" speed={2.5} /> : status}
      </div>

      <div className={"card" + (pz ? "" : " idle")} id="card" ref={card}>
        <div className="label">ANSWER CARD <span id="dot" className={"dot" + (screenOnline ? " on" : "")} /></div>
        <div className="icons" id="icons">
          {[0, 1, 2].map(i => <span key={i}>{pz ? pz.icons[i] : "?"}</span>)}
        </div>
        <div className="ans" id="ans">{pz ? pz.answer : "—"}</div>
        <div className="notes" id="notes">
          {[0, 1, 2].map(i => (
            <div key={i} className={"note" + (posted[i] ? " posted" : "")}>
              <b>{i + 1}</b><span>{pz ? pz.hints[i] : "…"}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="btns">
        <StarBorder id="begin" className={"b start" + (phase === "lobby" && !gone ? "" : " hidden")} color="#a3e635" radius={18}
          thickness={2} disabled={!screenOnline} onClick={tap("begin")}>▶ Start the game</StarBorder>
        <button id="team1" className="b t1" disabled={!playing} onClick={tap("team1")}>✔ {names[0]}</button>
        <button id="team2" className="b t2" disabled={!playing} onClick={tap("team2")}>✔ {names[1]}</button>
        <div className="row hintrow">
          {[1, 2, 3].map(n => {
            const p = !!posted[n - 1];
            return (
              <button key={n} id={"h" + n} className="b hint" disabled={!playing || p || !!pendingHints["hint" + n]}
                onClick={tap("hint" + n)}>{(p ? "✓ " : "💡 ") + n}</button>
            );
          })}
        </div>
        <div className="row">
          <button id="skip" className="b skip" disabled={!playing} onClick={tap("skip")}>⏭ Skip</button>
          <button id="pause" className="b pause" disabled={!(screenOnline && !gone && (phase === "playing" || phase === "paused"))}
            onClick={tap("pause")}>{phase === "paused" ? "▶ Resume" : "⏸ Pause"}</button>
        </div>
      </div>
      <div className={"toast" + (toast ? "" : " hidden")} id="toast">{toast}</div>
    </div>
  );
}
