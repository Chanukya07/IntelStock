"use client";
// Shown when something on the page crashes. Lets the player try again, or
// clear a saved game that may be causing the crash.
import { useEffect } from "react";

const STORAGE_KEY = "intelstock-game-v1";

export default function ErrorPage({ error, reset }: { error: unknown; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);

  const resetSave = () => {
    const ok = window.confirm("This deletes your saved game: practice money, trades, XP and badges. Start over?");
    if (!ok) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw != null) localStorage.setItem(`${STORAGE_KEY}-backup`, raw);   // keep a copy, just in case
      localStorage.removeItem(STORAGE_KEY);
    } catch { /* storage blocked */ }
    location.reload();
  };

  return (
    <main className="container" style={{ padding: "48px 16px", maxWidth: 520, margin: "0 auto" }}>
      <div className="card stack" role="alert">
        <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Oops, something went wrong</h1>
        <p className="muted" style={{ margin: 0 }}>
          IntelStock hit a problem and couldn&apos;t show this page. Your saved game is usually fine, so try again first.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          If it keeps happening, resetting your saved game starts you fresh with ₹10 lakh of practice money.
        </p>
        <div className="row">
          <button className="btn btn-primary" onClick={() => reset()}>Try again</button>
          <button className="btn btn-ghost" onClick={resetSave}>Reset saved game</button>
        </div>
      </div>
    </main>
  );
}
