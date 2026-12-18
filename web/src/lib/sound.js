// Sound effects, synthesised with the Web Audio API (no audio files).
let ctx;

export function unlockAudio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function beep(freq, start, dur, type = "square", vol = 0.2) {
  const c = unlockAudio(), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  const t = c.currentTime + start;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  count() { beep(660, 0, 0.25); },
  start() {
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
