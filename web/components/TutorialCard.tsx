"use client";
// The guided first trade. Reads state.tutorial from the engine and nudges the
// player to the right tab for each step. "Skip for now" / "Hide" saves the choice
// (tutorial.dismissed) through hideTutorial(); showTutorial() brings it back.
// `compact` renders a one-line "Step N: …" banner (used at the top of the Market tab).
import type { ReactNode } from "react";
import { useGame } from "@/components/GameProvider";
import { TUTORIAL_STEPS, TUTORIAL_XP } from "@/lib/game";
import styles from "./HomeTab.module.css";
import own from "./TutorialCard.module.css";

export default function TutorialCard({ compact = false }: { compact?: boolean }) {
  const { state, market, selected, setTab, dispatch, tutorialHidden, hideTutorial } = useGame();
  const t = state.tutorial;

  if (t.done || tutorialHidden) return null;

  const total = TUTORIAL_STEPS.length;
  const stepIndex = Math.min(Math.max(t.step, 0), total - 1);
  const step = TUTORIAL_STEPS[stepIndex];
  const closed = market != null && !market.open;

  if (compact) {
    return (
      <section className={own.compact} aria-label="Guided first trade">
        <span aria-hidden>🎯</span>
        <p className={own.compactText}>
          <strong>Step {stepIndex + 1} of {total}:</strong> {step.title}
        </p>
        <button className={`btn btn-ghost btn-sm ${own.hide}`} onClick={hideTutorial} aria-label="Hide the guided first trade">
          Hide
        </button>
      </section>
    );
  }

  let action: ReactNode = null;
  if (stepIndex === 0) {
    action = (
      <button className="btn btn-primary" onClick={() => { dispatch({ type: "tutorial_start" }); setTab("market"); }}>
        Start my first trade
      </button>
    );
  } else if (stepIndex === 1) {
    action = <button className="btn btn-primary" onClick={() => setTab("market")}>Go to Market</button>;
  } else if (stepIndex === 2) {
    action = selected == null
      ? <button className="btn btn-primary" onClick={() => setTab("market")}>Go to Market</button>
      : <p className={`${styles.hint} small`}>👉 Use the <strong>Buy</strong> box in the open {selected} panel.</p>;
  } else {
    action = <button className="btn btn-primary" onClick={() => setTab("portfolio")}>Open my portfolio</button>;
  }

  return (
    <section className={`card ${styles.tutorial}`} aria-labelledby="tutorial-title">
      <div className="spread">
        <span className="pill pill-gold">🎯 Guided first trade · +{TUTORIAL_XP} XP</span>
        {stepIndex > 0 && <span className="pill" aria-label={`Step ${stepIndex + 1} of ${total}`}>Step {stepIndex + 1} of {total}</span>}
      </div>

      {stepIndex > 0 && (
        <ol className={styles.dots} aria-hidden>
          {TUTORIAL_STEPS.map((_, i) => (
            <li key={i} className={i < stepIndex ? styles.dotDone : i === stepIndex ? styles.dotNow : ""} />
          ))}
        </ol>
      )}

      <h2 id="tutorial-title" className={styles.tutorialTitle}>
        {stepIndex === 0 ? "👋 Welcome to IntelStock!" : step.title}
      </h2>
      <p className="muted">{step.body}</p>
      {closed && (
        <p className="small callout callout-warn">
          The market is closed right now. In practice mode your order can still fill at the last price.
        </p>
      )}

      <div className="row">
        {action}
        <button className="btn btn-ghost btn-sm" onClick={hideTutorial}>Skip for now</button>
      </div>
    </section>
  );
}
