"use client";
// Badges tab: level ladder, every badge (earned or locked), and how to earn XP.
import { useGame } from "@/components/GameProvider";
import {
  BADGES, DAILY_TRADE_XP_CAP, LEVELS, MISSION_POOL, TUTORIAL_XP, levelFor,
  XP,
} from "@/lib/game";
import { count, istDateTime } from "@/lib/format";
import styles from "./BadgesTab.module.css";

// These amounts are written inline in applyEvent() in lib/game.ts.
// Keep them in step with the code there.
const VISIT_XP = XP.visit;
const TRADE_XP = XP.trade;
const LESSON_XP = XP.lesson;
const PERFECT_QUIZ_XP = XP.perfectQuiz;

const missionXp = MISSION_POOL.map((m) => m.xp);
const badgeXp = BADGES.map((b) => b.xp);
const range = (xs: number[]) => {
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return lo === hi ? `${lo}` : `${lo}–${hi}`;
};

const XP_WAYS: { icon: string; what: string; xp: string; note: string }[] = [
  { icon: "📅", what: "Visit every day", xp: `${VISIT_XP}`, note: "Once a day. Come back daily to build a streak." },
  { icon: "🔁", what: "Make a trade", xp: `${TRADE_XP}`, note: `For each of your first ${DAILY_TRADE_XP_CAP} trades a day.` },
  { icon: "📖", what: "Finish a lesson", xp: `${LESSON_XP}`, note: "The first time you finish each lesson." },
  { icon: "💯", what: "Perfect quiz", xp: `+${PERFECT_QUIZ_XP}`, note: "Get every quiz answer right in a lesson." },
  { icon: "🎯", what: "Daily missions", xp: range(missionXp), note: "Three new missions every day." },
  { icon: "🏅", what: "Unlock a badge", xp: range(badgeXp), note: "Each badge pays out once." },
  { icon: "👣", what: "Guided first trade", xp: `${TUTORIAL_XP}`, note: "Finish the step-by-step first trade." },
];

export default function BadgesTab() {
  const { state } = useGame();
  const lvl = levelFor(state.xp);
  const earnedCount = BADGES.filter((b) => state.badges[b.id]).length;
  const toNext = lvl.next ? lvl.next.xp - state.xp : 0;
  // Earned first (newest first), then locked in their listed order.
  const sorted = [...BADGES].sort((a, b) => {
    const ta = state.badges[a.id] ?? 0, tb = state.badges[b.id] ?? 0;
    if (ta && tb) return tb - ta;
    if (ta) return -1;
    if (tb) return 1;
    return 0;
  });

  return (
    <div className="stack">
      {/* Level summary */}
      <section className="card" aria-labelledby="level-heading">
        <div className="spread">
          <div>
            <div className="card-title" id="level-heading">Your level</div>
            <div className={styles.levelLine}>
              <span className={styles.levelNum}>Level {lvl.level}</span>
              <span className="pill pill-accent">{lvl.title}</span>
            </div>
          </div>
          <div className={styles.xpBox}>
            <div className="big-number">{count(state.xp)} XP</div>
            <div className="small muted">
              {lvl.next ? `${count(toNext)} XP to ${lvl.next.title}` : "Top level reached. Great work!"}
            </div>
          </div>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Progress to next level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(lvl.progress * 100)}
          style={{ marginTop: 12 }}
        >
          <span style={{ width: `${Math.round(lvl.progress * 100)}%` }} />
        </div>

        <h3 className={styles.subHeading}>Level ladder</h3>
        <ol className={styles.ladder}>
          {LEVELS.map((L, i) => {
            const n = i + 1;
            const status = n < lvl.level ? "done" : n === lvl.level ? "current" : "ahead";
            return (
              <li
                key={L.title}
                className={`${styles.rung} ${styles[status]}`}
                aria-current={status === "current" ? "step" : undefined}
              >
                <span className={styles.rungNum} aria-hidden="true">{status === "done" ? "✓" : n}</span>
                <span className={styles.rungTitle}>
                  {L.title}
                  {status === "current" && <span className={styles.srOnly}> (your level)</span>}
                </span>
                <span className={`${styles.rungXp} num`}>{count(L.xp)} XP</span>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Badges */}
      <section className="card" aria-labelledby="badges-heading">
        <div className="spread">
          <h2 className={styles.sectionHeading} id="badges-heading">Badges</h2>
          <span className="pill pill-gold">{earnedCount} of {BADGES.length} earned</span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Badges earned"
          aria-valuemin={0}
          aria-valuemax={BADGES.length}
          aria-valuenow={earnedCount}
          style={{ margin: "10px 0 14px" }}
        >
          <span style={{ width: `${(earnedCount / BADGES.length) * 100}%` }} />
        </div>
        <ul className={styles.grid}>
          {sorted.map((b) => {
            const at = state.badges[b.id];
            const earned = !!at;
            return (
              <li key={b.id} className={`${styles.badge} ${earned ? styles.earned : styles.locked}`}>
                <span className={styles.icon} aria-hidden="true">{earned ? b.icon : "🔒"}</span>
                <div className={styles.badgeBody}>
                  <div className={styles.badgeName}>
                    {b.name}
                    <span className={styles.srOnly}>{earned ? " (earned)" : " (locked)"}</span>
                  </div>
                  <div className="small muted">{b.desc}</div>
                  <div className={styles.badgeMeta}>
                    {earned ? (
                      <span className="tiny up">Earned {istDateTime(at)}</span>
                    ) : (
                      <span className="tiny muted">Locked</span>
                    )}
                    <span className={`tiny ${styles.reward}`}>+{b.xp} XP</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* How to earn XP */}
      <section className="card" aria-labelledby="xp-heading">
        <h2 className={styles.sectionHeading} id="xp-heading">How to earn XP</h2>
        <ul className={styles.ways}>
          {XP_WAYS.map((w) => (
            <li key={w.what} className={styles.way}>
              <span className={styles.wayIcon} aria-hidden="true">{w.icon}</span>
              <div className={styles.wayBody}>
                <div className={styles.wayWhat}>{w.what}</div>
                <div className="tiny muted">{w.note}</div>
              </div>
              <span className={`${styles.wayXp} num`}>{w.xp} XP</span>
            </li>
          ))}
        </ul>
        <p className="tiny muted" style={{ marginTop: 12 }}>
          XP is just for fun and learning. It's not money and it doesn't change your practice cash.
        </p>
      </section>
    </div>
  );
}
