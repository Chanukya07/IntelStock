"use client";
// Learn tab: short lessons, each with a short quiz that earns XP.
import { useEffect, useRef, useState, type RefObject } from "react";
import { useGame } from "@/components/GameProvider";
import { LESSONS, type Lesson } from "@/lib/lessons";
import type { LessonId } from "@/lib/lessonMeta";
import styles from "./LearnTab.module.css";

const LESSON_XP = 40;
const PERFECT_XP = 20;
const TAB_NAME = { market: "Market", portfolio: "Portfolio", coach: "Coach" } as const;

type Best = { score: number; total: number } | undefined;

export default function LearnTab() {
  const { state, lessonToOpen, clearLessonToOpen } = useGame();
  const [openId, setOpenId] = useState<LessonId | null>(
    () => (lessonToOpen && LESSONS.some((l) => l.id === lessonToOpen) ? lessonToOpen : null),
  );

  // Another tab asked to open a lesson (e.g. "Learn more" in the risk panel).
  useEffect(() => {
    if (!lessonToOpen) return;
    if (LESSONS.some((l) => l.id === lessonToOpen)) {
      setOpenId(lessonToOpen);
      if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    }
    clearLessonToOpen();
  }, [lessonToOpen, clearLessonToOpen]);
  const done = state.lessonsDone;

  const doneCount = LESSONS.filter((l) => done[l.id]).length;
  const total = LESSONS.length;
  const upNext = LESSONS.find((l) => !done[l.id]) ?? null;
  const xpLeft = LESSONS.reduce((sum, l) => {
    const b = done[l.id];
    if (!b) return sum + LESSON_XP + PERFECT_XP;
    return sum + (b.total > 0 && b.score === b.total ? 0 : PERFECT_XP);
  }, 0);

  const open = (id: LessonId) => {
    setOpenId(id);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  const lesson = openId ? LESSONS.find((l) => l.id === openId) : undefined;
  if (lesson) {
    const nextAfter = LESSONS.find((l) => l.id !== lesson.id && !done[l.id]) ?? null;
    return (
      <LessonView
        key={lesson.id}
        lesson={lesson}
        best={done[lesson.id]}
        nextLesson={nextAfter}
        onBack={() => { setOpenId(null); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); }}
        onOpen={open}
      />
    );
  }

  const pctDone = Math.round((doneCount / total) * 100);
  return (
    <section className="stack" aria-labelledby="learn-title">
      <div className={`card ${styles.hero}`}>
        <div className="spread">
          <div>
            <h2 id="learn-title" style={{ marginBottom: 4 }}>📚 Learn the market</h2>
            <p className="small muted" style={{ margin: 0 }}>
              Short lessons, then a short quiz. Earn {LESSON_XP} XP per lesson and +{PERFECT_XP} XP for a perfect quiz.
            </p>
          </div>
          <span className="pill pill-gold">{xpLeft > 0 ? `${xpLeft} XP left to earn` : "All XP earned 🎉"}</span>
        </div>
        <div className={styles.progressRow}>
          <span className="small"><strong>{doneCount}</strong> of {total} lessons done</span>
          <span className="small muted num">{pctDone}%</span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Lessons completed"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={doneCount}
          aria-valuetext={`${doneCount} of ${total} lessons done`}
        >
          <span style={{ width: `${pctDone}%` }} />
        </div>
      </div>

      {upNext ? (
        <div className={`callout ${styles.upNext}`}>
          <div>
            <div className="card-title" style={{ marginBottom: 2 }}>Up next</div>
            <div className={styles.upNextTitle}><span aria-hidden>{upNext.icon}</span> {upNext.title}</div>
            <div className="small muted">{upNext.minutes} min · {upNext.summary}</div>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => open(upNext.id)}>
            {doneCount === 0 ? "Start learning" : "Continue"}
          </button>
        </div>
      ) : (
        <div className="callout">
          <strong>🎓 You finished every lesson!</strong>{" "}
          <span className="small muted">
            {xpLeft > 0 ? "Retake a quiz to get a perfect score and earn the bonus XP." : "Retake any quiz to keep your knowledge sharp."}
          </span>
        </div>
      )}

      <ol className={styles.list} aria-label="Lessons">
        {LESSONS.map((l, i) => {
          const b = done[l.id];
          const perfect = !!b && b.total > 0 && b.score === b.total;
          return (
            <li key={l.id}>
              <button
                type="button"
                className={`card ${styles.lessonCard} ${b ? styles.isDone : ""}`}
                onClick={() => open(l.id)}
                aria-label={`Lesson ${i + 1}: ${l.title}. ${l.minutes} minutes. ${b ? `Done, best score ${b.score} of ${b.total}.` : "Not started."}`}
              >
                <span className={styles.icon} aria-hidden>{l.icon}</span>
                <span className={styles.cardBody}>
                  <span className={styles.cardTop}>
                    <span className={styles.cardTitle}>{l.title}</span>
                    <span className="tiny muted">{l.minutes} min</span>
                  </span>
                  <span className="small muted">{l.summary}</span>
                  {b ? (
                    <span className={styles.doneLine}>
                      <span className={styles.tick} aria-hidden>✓</span>
                      <span className="tiny">Best score {b.score}/{b.total}{perfect ? " · Perfect ⭐" : ""}</span>
                    </span>
                  ) : (
                    <span className="tiny muted">+{LESSON_XP} XP · +{PERFECT_XP} for a perfect quiz</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type Phase = "read" | "quiz" | "result";

function LessonView({ lesson, best, nextLesson, onBack, onOpen }: {
  lesson: Lesson;
  best: Best;
  nextLesson: Lesson | null;
  onBack: () => void;
  onOpen: (id: LessonId) => void;
}) {
  const { dispatch, setTab } = useGame();
  const [phase, setPhase] = useState<Phase>("read");
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [earned, setEarned] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const quizRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // Move keyboard / screen reader focus to the new screen's heading.
  useEffect(() => {
    const el = phase === "read" ? headingRef.current : phase === "quiz" ? quizRef.current : resultRef.current;
    el?.focus();
  }, [phase, qi]);

  // After answering, the option buttons are disabled, so move focus to Next.
  useEffect(() => {
    if (picked !== null) nextRef.current?.focus();
  }, [picked]);

  const quiz = lesson.quiz;
  const q = quiz[qi];
  const answered = picked !== null;
  const correct = answered && picked === q.answer;
  const isLast = qi === quiz.length - 1;

  const startQuiz = () => {
    setQi(0); setPicked(null); setScore(0); setEarned(0); setPhase("quiz");
  };

  const pick = (i: number) => {
    if (answered) return;
    setPicked(i);
    if (i === q.answer) setScore((s) => s + 1);
  };

  const next = () => {
    if (!answered) return;
    if (!isLast) { setQi(qi + 1); setPicked(null); return; }
    const total = quiz.length;
    const firstTime = !best;
    const wasPerfect = !!best && best.total > 0 && best.score === best.total;
    const nowPerfect = total > 0 && score === total;
    setEarned((firstTime ? LESSON_XP : 0) + (nowPerfect && !wasPerfect ? PERFECT_XP : 0));
    dispatch({ type: "lesson_done", id: lesson.id, score, total });
    setPhase("result");
  };

  const progressPct = Math.round(((qi + (answered ? 1 : 0)) / quiz.length) * 100);

  return (
    <section className="stack" aria-labelledby={`lesson-${lesson.id}`}>
      <div className="row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>← All lessons</button>
      </div>

      <header className={`card ${styles.lessonHead}`}>
        <span className={styles.bigIcon} aria-hidden>{lesson.icon}</span>
        <div>
          <h2 id={`lesson-${lesson.id}`} ref={headingRef} tabIndex={-1} className={styles.focusHeading}>{lesson.title}</h2>
          <div className="row" style={{ gap: 8 }}>
            <span className="pill">{lesson.minutes} min read</span>
            {best ? <span className="pill pill-accent">✓ Best {best.score}/{best.total}</span> : <span className="pill pill-gold">+{LESSON_XP} XP</span>}
          </div>
        </div>
      </header>

      {phase === "read" && (
        <>
          <div className="stack">
            {lesson.sections.map((s, i) => (
              <article key={s.heading} className={`card ${styles.section}`}>
                <h3><span className={styles.stepNum} aria-hidden>{i + 1}</span>{s.heading}</h3>
                <p style={{ margin: 0 }}>{s.body}</p>
              </article>
            ))}
          </div>

          {lesson.tryIt && (
            <div className={`callout ${styles.tryIt}`}>
              <div>
                <div className="card-title" style={{ marginBottom: 2 }}>Try it in the game</div>
                <div className="small">{lesson.tryIt.text}</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setTab(lesson.tryIt!.tab)}>
                Go to {TAB_NAME[lesson.tryIt.tab]} →
              </button>
            </div>
          )}

          <div className={`card ${styles.quizCta}`}>
            <div>
              <h3 style={{ marginBottom: 2 }}>Ready for the quiz?</h3>
              <p className="small muted" style={{ margin: 0 }}>{quiz.length} quick questions. Get them all right for +{PERFECT_XP} bonus XP.</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={startQuiz}>{best ? "Retake quiz" : "Start quiz"}</button>
          </div>
        </>
      )}

      {phase === "quiz" && q && (
        <div className="card stack">
          <div className="stack-sm">
            <div className="spread">
              <span className="card-title" style={{ margin: 0 }}>Question {qi + 1} of {quiz.length}</span>
              <span className="tiny muted num">Score {score}</span>
            </div>
            <div className="progress" aria-hidden><span style={{ width: `${progressPct}%` }} /></div>
          </div>
          <h3 id="quiz-q" ref={quizRef} tabIndex={-1} className={styles.focusHeading}>{q.q}</h3>
          <div className={styles.options} role="group" aria-labelledby="quiz-q">
            {q.options.map((opt, i) => {
              const isAnswer = i === q.answer;
              const isPicked = i === picked;
              const cls = !answered ? "" : isAnswer ? styles.right : isPicked ? styles.wrong : styles.dim;
              return (
                <button
                  key={opt}
                  type="button"
                  className={`${styles.option} ${cls}`}
                  onClick={() => pick(i)}
                  disabled={answered}
                  aria-pressed={isPicked}
                >
                  <span className={styles.optLetter} aria-hidden>{String.fromCharCode(65 + i)}</span>
                  <span>{opt}</span>
                  {answered && isAnswer && <span className={styles.mark}><span aria-hidden>✓</span><span className={styles.srOnly}> (correct answer)</span></span>}
                  {answered && isPicked && !isAnswer && <span className={styles.mark}><span aria-hidden>✗</span><span className={styles.srOnly}> (your answer, wrong)</span></span>}
                </button>
              );
            })}
          </div>
          <div role="status" aria-live="polite">
            {answered && (
              <div className={`callout ${correct ? styles.fbRight : "callout-warn"}`}>
                <strong>{correct ? "✅ Correct!" : "❌ Not quite."}</strong>{" "}
                <span className="small">{q.explain}</span>
              </div>
            )}
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button ref={nextRef} type="button" className="btn btn-primary" onClick={next} disabled={!answered}>
              {isLast ? "See my score" : "Next question →"}
            </button>
          </div>
        </div>
      )}

      {phase === "result" && (
        <ResultCard
          score={score}
          total={quiz.length}
          earned={earned}
          headingRef={resultRef}
          nextLesson={nextLesson}
          onRetake={startQuiz}
          onReview={() => setPhase("read")}
          onBack={onBack}
          onOpen={onOpen}
        />
      )}
    </section>
  );
}

function ResultCard({ score, total, earned, headingRef, nextLesson, onRetake, onReview, onBack, onOpen }: {
  score: number; total: number; earned: number;
  headingRef: RefObject<HTMLHeadingElement | null>;
  nextLesson: Lesson | null;
  onRetake: () => void; onReview: () => void; onBack: () => void; onOpen: (id: LessonId) => void;
}) {
  const perfect = score === total;
  const message = perfect ? "Perfect score! You really get this."
    : score >= total - 1 ? "Nice work! Just one to review."
    : score > 0 ? "Good start. Read the lesson again and retake the quiz."
    : "No worries, everyone starts somewhere. Review the lesson and try again.";

  return (
    <div className={`card ${styles.result}`}>
      <div className={styles.resultEmoji} aria-hidden>{perfect ? "🏆" : score > 0 ? "👍" : "📖"}</div>
      <h3 ref={headingRef} tabIndex={-1} className={styles.focusHeading}>You scored {score} out of {total}</h3>
      <p className="muted" style={{ marginBottom: 10 }}>{message}</p>
      {earned > 0
        ? <p><span className="pill pill-gold">+{earned} XP earned</span></p>
        : <p className="small muted">No new XP this time. {perfect ? "You already earned it all for this lesson." : `Get a perfect score for +${PERFECT_XP} XP.`}</p>}
      <div className={styles.resultActions}>
        {nextLesson && (
          <button type="button" className="btn btn-primary" onClick={() => onOpen(nextLesson.id)}>
            Up next: {nextLesson.title} →
          </button>
        )}
        <button type="button" className="btn" onClick={onRetake}>Retake quiz</button>
        <button type="button" className="btn" onClick={onReview}>Review lesson</button>
        <button type="button" className="btn btn-ghost" onClick={onBack}>All lessons</button>
      </div>
    </div>
  );
}
