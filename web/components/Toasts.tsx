"use client";
import { useEffect } from "react";
import { useGame } from "./GameProvider";

const ICON = { xp: "✨", badge: "🏅", level: "⬆️", mission: "✅", info: "ℹ️", error: "⚠️" } as const;

export default function Toasts() {
  const { toasts, dismissToast } = useGame();
  useEffect(() => {
    if (!toasts.length) return;
    const oldest = toasts[0];
    const ms = oldest.kind === "badge" || oldest.kind === "level" || oldest.kind === "error" ? 6000 : 3500;
    const t = setTimeout(() => dismissToast(oldest.id), ms);
    return () => clearTimeout(t);
  }, [toasts, dismissToast]);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span aria-hidden>{ICON[t.kind]}</span>
          <span>{t.text}</span>
          <button onClick={() => dismissToast(t.id)} aria-label="Dismiss">✕</button>
        </div>
      ))}
    </div>
  );
}
