"use client";
// Coach tip shown right after a fill, about that one fill.
import { useMemo, useState } from "react";
import { useGame } from "@/components/GameProvider";
import { tipsForFill } from "@/lib/coach";
import styles from "./CoachTab.module.css";

export default function CoachTip({ fillId }: { fillId: string }) {
  const { state, quotes } = useGame();
  const [hidden, setHidden] = useState<string | null>(null);

  const fill = useMemo(() => state.fills.find((f) => f.id === fillId) ?? null, [fillId, state.fills]);

  // Work out tips once per fill, so they don't jump around as prices tick.
  const tips = useMemo(() => (fill ? tipsForFill(state, fill, quotes) : []),
    [fill?.id]);

  if (!fill || tips.length === 0 || hidden === fill.id) return null;

  return (
    <aside className={`card card-tight ${styles.tip}`} aria-label="Coach tip" aria-live="polite">
      <div className="spread">
        <div className="card-title" style={{ margin: 0 }}><span aria-hidden>🤖</span> Coach</div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHidden(fill.id)} aria-label="Hide coach tip">✕</button>
      </div>
      <ul className={styles.tipList}>
        {tips.map((t) => (
          <li key={t.title}>
            <strong>{t.title}</strong>
            <p className="small">{t.body}</p>
          </li>
        ))}
      </ul>
    </aside>
  );
}
