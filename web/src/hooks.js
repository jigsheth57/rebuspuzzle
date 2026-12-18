import { useEffect, useSyncExternalStore } from "react";
import gsap from "gsap";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { engine } from "./lib/engine.js";

export const useEngine = () => useSyncExternalStore(engine.subscribe, engine.getSnapshot);

// Respect the OS "reduce motion" setting for our own GSAP animations.
export const motionOK = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Lenis smooth scrolling, driven by GSAP's ticker (the single frame driver).
export function useSmoothScroll() {
  useEffect(() => {
    const lenis = new Lenis({ autoRaf: false });
    const raf = time => lenis.raf(time * 1000); // GSAP gives seconds, Lenis wants ms
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => { gsap.ticker.remove(raf); lenis.destroy(); };
  }, []);
}

// Burst of emoji confetti from an element (GSAP).
export function burst(el, emojis = ["🎉", "✨", "⭐", "🎊"], count = 16) {
  if (!el || !motionOK()) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  for (let i = 0; i < count; i++) {
    const n = document.createElement("span");
    n.className = "confetti";
    n.textContent = emojis[i % emojis.length];
    n.style.left = cx + "px"; n.style.top = cy + "px";
    document.body.appendChild(n);
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 260;
    gsap.fromTo(n, { scale: 0.4, opacity: 1 }, {
      x: Math.cos(a) * d, y: Math.sin(a) * d + 80, rotation: (Math.random() - 0.5) * 540,
      scale: 1 + Math.random(), opacity: 0, duration: 1.1 + Math.random() * 0.6, ease: "power3.out",
      onComplete: () => n.remove()
    });
  }
}
