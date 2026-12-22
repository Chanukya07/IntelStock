"use client";
import { useEffect, useRef, useState } from "react";

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * Eases a number from its previous value to the new one, so a total that changes
 * settles into place instead of jumping. Returns the value to show this frame.
 */
export function useCountUp(target: number, ms = 900): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (!Number.isFinite(target)) { setShown(target); return; }
    const start = from.current;
    if (start === target || reducedMotion()) { from.current = target; setShown(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = start + (target - start) * e;
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

/**
 * Returns "tick-up" or "tick-down" for a moment after the value changes, and a key
 * that changes with each tick so the glow replays. Empty on the first render.
 */
export function useTick(value: number | null | undefined): { cls: string; key: number } {
  const prev = useRef(value);
  const [state, setState] = useState({ cls: "", key: 0 });
  useEffect(() => {
    const p = prev.current;
    prev.current = value;
    if (p == null || value == null || p === value) return;
    setState((s) => ({ cls: value > p ? "tick-up" : "tick-down", key: s.key + 1 }));
  }, [value]);
  return state;
}
