import { Component, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import Aurora from "./components/Aurora.jsx";
import SplitText from "./components/SplitText/SplitText.jsx";
import ShinyText from "./components/ShinyText.jsx";
import SpotlightCard from "./components/SpotlightCard.jsx";
import CountUp from "./components/CountUp/CountUp.jsx";
import StarBorder from "./components/StarBorder.jsx";
import makeQR from "./lib/qr.js";
import { PUZZLES } from "./lib/puzzles.js";
import { engine, ROUND_SECONDS } from "./lib/engine.js";
import { burst, motionOK, useEngine, useSmoothScroll } from "./hooks.js";

gsap.registerPlugin(useGSAP);

// If WebGL is unavailable the page still works, just without the animated backdrop.
class Safe extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

const MODES = [
  { id: "easy", icon: "⭐", title: "Easy", blurb: "Everyday sayings", color: "#fbbf24" },
  { id: "advanced", icon: "🔥", title: "Advanced", blurb: "Trickier sayings", color: "#fb7185" }
];

/* ---------------- setup ---------------- */
function Setup() {
  const [mode, setMode] = useState("easy");
  const [n1, setN1] = useState("Team 1");
  const [n2, setN2] = useState("Team 2");
  const start = () => engine.startGame({
    mode, names: [n1.trim() || "Team 1", n2.trim() || "Team 2"], fresh: true
  });
  return (
    <section id="setup" className="screen setup">
      <div className="logo">🧩</div>
      <SplitText text="Rebus Puzzle" tag="h1" className="title" trigger="load" splitType="chars"
        delay={45} duration={1.1} textAlign="center" />
      <ShinyText text="Guess the saying from the 3 pictures!" className="sub" color="#d3dcf5"
        shineColor="#ffffff" speed={3.5} />

      <div className="teams-setup">
        <label>Team 1<input id="name1" value={n1} maxLength={18} onChange={e => setN1(e.target.value)} /></label>
        <label>Team 2<input id="name2" value={n2} maxLength={18} onChange={e => setN2(e.target.value)} /></label>
      </div>

      <div className="modes">
        {MODES.map(m => (
          <SpotlightCard key={m.id} data-mode={m.id} role="button" tabIndex={0}
            className={"mode" + (mode === m.id ? " sel" : "")} spotlightColor={m.color} spotlightSize={320}
            onClick={() => setMode(m.id)}
            onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode(m.id); } }}>
            <div className="mode-icon">{m.icon}</div>
            <div className="mode-title">{m.title}</div>
            <div className="mode-blurb">{m.blurb}<span>{PUZZLES[m.id].length} puzzles</span></div>
          </SpotlightCard>
        ))}
      </div>

      <StarBorder id="startBtn" className="start-btn" color="#a3e635" radius={28} thickness={2}
        duration={5} glow={0.8} onClick={start}>▶ Start Game</StarBorder>
      <p className="keys"><b>1</b> Team 1 · <b>2</b> Team 2 · <b>S</b> Skip · <b>H</b> Hint · <b>R</b> Answer · <b>Space</b> Pause</p>
    </section>
  );
}

/* ---------------- game ---------------- */
function ScoreCard({ team, name, score, celebrate }) {
  const card = useRef(null), pts = useRef(null), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (motionOK()) gsap.fromTo(pts.current, { scale: 1.7 }, { scale: 1, duration: 0.8, ease: "elastic.out(1, 0.45)" });
    if (celebrate) burst(card.current);
  }, [score]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={card} className={"score t" + (team + 1)}>
      <div className="tname" id={"tn" + (team + 1)}>{name}</div>
      <div ref={pts} className="pts" id={"s" + (team + 1)}>{score}</div>
    </div>
  );
}

const RING = 2 * Math.PI * 46;

function Timer({ timeLeft }) {
  const ring = useRef(null), prev = useRef(timeLeft);
  useEffect(() => {
    const jump = Math.abs(prev.current - timeLeft) > 1;
    prev.current = timeLeft;
    gsap.to(ring.current, {
      strokeDashoffset: RING * (1 - timeLeft / ROUND_SECONDS),
      duration: motionOK() && !jump ? 1 : 0.4, ease: "none", overwrite: true
    });
  }, [timeLeft]);
  const low = timeLeft <= 10 && timeLeft > 0;
  return (
    <div className={"timer-wrap" + (low ? " low" : "")}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="ring-bg" cx="50" cy="50" r="46" />
        <circle ref={ring} className="ring" cx="50" cy="50" r="46"
          strokeDasharray={RING} strokeDashoffset={0} transform="rotate(-90 50 50)" />
      </svg>
      <div id="timer" className="timer">{timeLeft}</div>
    </div>
  );
}

function Hint({ i, text, shown }) {
  const el = useRef(null), was = useRef(shown);
  useEffect(() => {
    if (shown && !was.current && motionOK()) {
      gsap.fromTo(el.current, { y: 40, scale: 0.7 }, { y: 0, scale: 1, duration: 0.8, ease: "elastic.out(1, 0.6)" });
    }
    was.current = shown;
  }, [shown]);
  return (
    <div ref={el} className={"hint" + (shown ? "" : " hidden")}>
      <b>💡 Hint {i + 1}:</b> {text}
    </div>
  );
}

function Lobby({ s }) {
  const svg = useMemo(() => (s.hostUrl ? makeQR(s.hostUrl) : ""), [s.hostUrl]);
  const ok = s.hostCount > 0;
  return (
    <div id="lobby" className={"overlay" + (s.phase === "lobby" ? "" : " hidden")}>
      <div className="lobbybox">
        <h2>📱 Scan to be the Host</h2>
        <p>The host's phone shows each answer, posts hints and awards the points.</p>
        <div id="qr" dangerouslySetInnerHTML={{ __html: svg }} />
        <div id="lobbyUrl">{s.hostUrl}</div>
        <div id="hostStatus" className={ok ? "ok" : ""}>{ok ? "✅ Phone connected!" : "⏳ Waiting for phone…"}</div>
        <StarBorder id="beginBtn" className="start-btn small" color="#a3e635" radius={24} thickness={2}
          onClick={engine.beginCountIn}>▶ Begin Game</StarBorder>
      </div>
    </div>
  );
}

function Game() {
  const s = useEngine();
  const root = useRef(null), countEl = useRef(null), answerEl = useRef(null);

  // pictures fly in for every new puzzle
  useGSAP(() => {
    if (!motionOK() || s.seq === 0) return;
    gsap.fromTo(".img", { y: 80, scale: 0.55, rotate: i => (i - 1) * -10, opacity: 0 },
      { y: 0, scale: 1, rotate: 0, opacity: 1, duration: 0.75, stagger: 0.12, ease: "back.out(1.7)" });
  }, { dependencies: [s.seq], scope: root });

  useEffect(() => {
    if (s.count !== null && motionOK()) {
      gsap.fromTo(countEl.current, { scale: 2.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.55, ease: "back.out(2)" });
    }
  }, [s.count]);

  useEffect(() => {
    if (s.answer && motionOK()) gsap.from(answerEl.current, { scale: 0.7, duration: 0.6, ease: "back.out(2)" });
  }, [s.answer]);

  const celebrate = t => s.pointEvent && s.pointEvent.team === t;
  return (
    <section id="game" className="game" ref={root}>
      <header className="hud">
        <ScoreCard team={0} name={s.names[0]} score={s.scores[0]} celebrate={celebrate(0)} />
        <Timer timeLeft={s.timeLeft} />
        <ScoreCard team={1} name={s.names[1]} score={s.scores[1]} celebrate={celebrate(1)} />
      </header>

      <div className="puzzle" id="puzzle">
        {s.icons.map((ic, i) => <div className="img" id={"i" + i} key={i}>{ic}</div>)}
      </div>

      <div className="info">
        <div id="answer" ref={answerEl} className={"answer" + (s.answerGood ? " good" : "")}>{s.answer}</div>
        <div id="hints" className="hints">
          {[0, 1, 2].map(i => <Hint key={i} i={i} text={s.hints[i]} shown={!!s.posted[i]} />)}
        </div>
      </div>

      <footer className="controls">
        <button id="c1" className="act t1" onClick={() => engine.correct(0)}>✔ {s.names[0]} got it</button>
        <button id="skip" className="act skip" onClick={engine.skip}>⏭ Skip</button>
        <button id="hint" className="act hintbtn" disabled={s.posted.every(Boolean)} onClick={engine.postNextHint}>💡 Hint</button>
        <button id="reveal" className="act reveal" onClick={engine.reveal}>👁 Answer</button>
        <button id="c2" className="act t2" onClick={() => engine.correct(1)}>✔ {s.names[1]} got it</button>
      </footer>

      <div id="pause" className={"overlay" + (s.paused ? "" : " hidden")}>
        <div className="pausebox">⏸ PAUSED<small>Press Space to resume</small></div>
      </div>
      <div id="countin" className={"overlay" + (s.count !== null ? "" : " hidden")}>
        <div id="countnum" ref={countEl}>{s.count}</div>
      </div>
      <Lobby s={s} />
      <div id="hostPill" className={"pill" + (s.hasSession ? "" : " hidden") + (s.hostCount > 0 ? "" : " off")}>
        {s.hostCount > 0 ? "📱 Host phone connected" : "📱 No host phone"}
      </div>
    </section>
  );
}

/* ---------------- result ---------------- */
function Result() {
  const s = useEngine();
  const tie = s.scores[0] === s.scores[1];
  return (
    <section id="result" className="screen result">
      <div className="trophy">{tie ? "🤝" : "🏆"}</div>
      <SplitText key={s.winner} text={s.winner} tag="h1" className="winner" trigger="load" splitType="words"
        delay={120} duration={1} effect="blur" />
      <div className="final">
        {[0, 1].map(t => (
          <div key={t} className={"final-card t" + (t + 1) + (!tie && s.scores[t] > s.scores[1 - t] ? " win" : "")}>
            <div className="tname">{s.names[t]}</div>
            <CountUp to={s.scores[t]} trigger="load" duration={1.4} className="final-pts" />
          </div>
        ))}
      </div>
      <div className="modes">
        <StarBorder id="again" className="start-btn small" color="#a3e635" radius={24} thickness={2}
          onClick={() => engine.startGame({ mode: s.mode, names: s.names, fresh: false })}>🔁 Play Again</StarBorder>
        <button id="menu" className="ghost" onClick={engine.toMenu}>🏠 Menu</button>
      </div>
    </section>
  );
}

/* ---------------- app ---------------- */
export default function App() {
  const s = useEngine();
  useSmoothScroll();

  useEffect(() => {
    const onKey = e => {
      if (e.target.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (k === "1") engine.correct(0);
      else if (k === "2") engine.correct(1);
      else if (k === "s" || k === "arrowright") engine.skip();
      else if (k === "h") engine.postNextHint();
      else if (k === "r") engine.reveal();
      else if (k === " ") { e.preventDefault(); engine.togglePause(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const page = useRef(null);
  useGSAP(() => {
    if (motionOK()) gsap.fromTo(page.current, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, ease: "power2.out" });
  }, { dependencies: [s.view] });

  return (
    <>
      <div className="bg">
        <Safe>
          <Aurora colorStops={["#7c3aed", "#06b6d4", "#f472b6"]} amplitude={1} blend={0.7} speed={0.5}
            height={0.55} glow={0.6} brightness={0.85} mouseInteraction={false} dpr={1}
            opacity={s.view === "game" ? 0.38 : 0.6} />
        </Safe>
      </div>
      <main className="app" ref={page}>
        {s.view === "setup" && <Setup />}
        {s.view === "game" && <Game />}
        {s.view === "result" && <Result />}
      </main>
    </>
  );
}
