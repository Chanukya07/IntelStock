"use client";
// Lets players pick their own starting budget. Before the first order it just
// changes the budget; after that, a new budget means a fresh game.
import { useId, useState } from "react";
import { useGame } from "@/components/GameProvider";
import { BUDGET_PRESETS, MAX_BUDGET, MIN_BUDGET, isUntouched, validBudget } from "@/lib/game";
import { rupees } from "@/lib/format";
import styles from "./BudgetPicker.module.css";

/** "₹10,000", "₹1 lakh", "₹2.5 crore": the way people say budgets out loud. */
export function budgetLabel(n: number): string {
  const trim = (x: number) => String(Math.round(x * 100) / 100);
  if (n >= 1e7 && Math.round(n / 1e5) * 1e5 === n) return `₹${trim(n / 1e7)} crore`;
  if (n >= 1e5 && Math.round(n / 1e3) * 1e3 === n) return `₹${trim(n / 1e5)} lakh`;
  return rupees(n, 0);
}

/** Digits from what the player typed ("2,50,000" or "250000"), or null. */
function parseAmount(text: string): number | null {
  const digits = text.replace(/[₹,\s]/g, "");
  if (!/^\d{1,12}$/.test(digits)) return null;
  return Number(digits);
}

export default function BudgetPicker({ onDone }: { onDone: () => void }) {
  const { state, startWithBudget } = useGame();
  const [preset, setPreset] = useState<number | null>(
    (BUDGET_PRESETS as readonly number[]).includes(state.startCash) ? state.startCash : null,
  );
  const [custom, setCustom] = useState(
    (BUDGET_PRESETS as readonly number[]).includes(state.startCash) ? "" : String(state.startCash),
  );
  const inputId = useId();
  const hintId = useId();

  const typed = custom.trim() ? parseAmount(custom) : null;
  const chosen = custom.trim() ? validBudget(typed) : preset;
  const showError = custom.trim() !== "" && chosen == null;
  const fresh = isUntouched(state);

  const confirm = () => {
    if (chosen == null) return;
    startWithBudget(chosen);
    onDone();
  };

  return (
    <section className={`card ${styles.picker}`} aria-labelledby="h-budget">
      <h2 id="h-budget" className={styles.title}>Choose your starting budget</h2>
      <p className="small muted">
        {fresh
          ? "Pick how much practice money you start with. You can change it until you place your first order."
          : "A new budget starts a new game. Your trades, XP, badges and lessons are cleared."}
      </p>

      <div className={styles.presets} role="group" aria-label="Budget presets">
        {BUDGET_PRESETS.map((b) => (
          <button
            key={b}
            type="button"
            className={styles.preset}
            aria-pressed={!custom.trim() && preset === b}
            onClick={() => { setPreset(b); setCustom(""); }}
          >
            {budgetLabel(b)}
          </button>
        ))}
      </div>

      <label htmlFor={inputId} className="small">Or type your own amount</label>
      <div className={styles.inputRow}>
        <span className={styles.rupee} aria-hidden>₹</span>
        <input
          id={inputId}
          className={`input ${styles.input}`}
          inputMode="numeric"
          autoComplete="off"
          placeholder="For example 2,50,000"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") confirm(); }}
          aria-describedby={hintId}
          aria-invalid={showError || undefined}
        />
      </div>
      <p id={hintId} className={`tiny ${showError ? "down" : "muted"}`}>
        {showError
          ? `Enter an amount from ${rupees(MIN_BUDGET, 0)} to ${budgetLabel(MAX_BUDGET)}.`
          : `Any amount from ${rupees(MIN_BUDGET, 0)} to ${budgetLabel(MAX_BUDGET)}.`}
      </p>

      <div className={styles.actions}>
        <button type="button" className={`btn ${fresh ? "btn-primary" : "btn-sell"}`} disabled={chosen == null} onClick={confirm}>
          {chosen == null ? "Pick a budget" : fresh ? `Use ${budgetLabel(chosen)}` : `Start over with ${budgetLabel(chosen)}`}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </section>
  );
}
