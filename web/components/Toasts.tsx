"use client";
// Toast stack. Each toast has an expiresAt; one timer runs to the soonest one.
// Hovering or focusing the stack pauses the countdown so toasts can be read.
import { useEffect, useRef, useState, type FocusEvent } from "react";
import { useGame, type Toast } from "./GameProvider";
import styles from "./Toasts.module.css";

const ICON = { xp: "✨", badge: "🏅", level: "⬆️", mission: "✅", info: "ℹ️", error: "⚠️" } as const;

export default function Toasts() {
  const { toasts, dismissToast } = useGame();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const pausedAt = useRef<number | null>(null);
  const extra = useRef(new Map<number, number>());   // toast id -> ms added by pauses
  const [tick, setTick] = useState(0);

  // When a pause ends, push back each toast's expiry by the time it spent paused.
  useEffect(() => {
    if (paused) {
      if (pausedAt.current == null) pausedAt.current = Date.now();
      return;
    }
    const start = pausedAt.current;
    if (start == null) return;
    pausedAt.current = null;
    const now = Date.now();
    for (const t of toasts) {
      const from = Math.max(start, t.createdAt);
      if (now > from) extra.current.set(t.id, (extra.current.get(t.id) ?? 0) + (now - from));
    }
    setTick((n) => n + 1);
  }, [paused, toasts]);

  // Forget extensions for toasts that are gone. An empty stack can't be hovered or focused.
  useEffect(() => {
    if (!toasts.length) { setHovered(false); setFocused(false); }
    const ids = new Set(toasts.map((t) => t.id));
    for (const id of extra.current.keys()) if (!ids.has(id)) extra.current.delete(id);
  }, [toasts]);

  useEffect(() => {
    if (paused || !toasts.length) return;
    const expiry = (t: Toast) => t.expiresAt + (extra.current.get(t.id) ?? 0);
    const soonest = Math.min(...toasts.map(expiry));
    const timer = setTimeout(() => {
      const now = Date.now();
      for (const t of toasts) if (expiry(t) <= now) dismissToast(t.id);
    }, Math.max(0, soonest - Date.now()));
    return () => clearTimeout(timer);
  }, [toasts, paused, dismissToast, tick]);

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  };

  return (
    <div
      className="toasts"
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
    >
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span aria-hidden>{ICON[t.kind]}</span>
          <span>{t.text}</span>
          <button className={styles.dismiss} onClick={() => dismissToast(t.id)} aria-label="Dismiss notification">✕</button>
        </div>
      ))}
    </div>
  );
}
