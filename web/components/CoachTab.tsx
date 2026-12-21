"use client";
// The Coach tab: a portfolio review, built-in answers, and an AI chat.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useGame } from "@/components/GameProvider";
import { FAQ, portfolioReview } from "@/lib/coach";
import { availableCash, levelFor, portfolioSummary, type GameState } from "@/lib/game";
import { rupees } from "@/lib/format";
import type { CoachMessage, Quote } from "@/lib/types";
import styles from "./CoachTab.module.css";

type ChatItem =
  | { id: number; kind: "user"; content: string }
  | { id: number; kind: "ai"; content: string }
  | { id: number; kind: "builtin"; content: string }
  | { id: number; kind: "note"; content: string };

const MAX_INPUT = 1_000;
const TONE_ICON = { good: "✅", warn: "⚠️", info: "💡" } as const;

function buildContext(state: GameState, quotes: Record<string, Quote>): string {
  const sum = portfolioSummary(state, quotes);
  const lvl = levelFor(state.xp);
  const lines = [
    `Cash available: ${rupees(availableCash(state, quotes), 0)}`,
    `Total value: ${rupees(sum.total, 0)} (started with ₹10,00,000)`,
    `Level ${lvl.level} (${lvl.title}), ${state.xp} XP`,
    `Lessons done: ${Object.keys(state.lessonsDone).length}`,
    `Trades made: ${state.fills.length}, waiting orders: ${state.pending.length}`,
  ];
  const syms = Object.keys(state.holdings);
  if (syms.length) {
    lines.push("Holdings (symbol qty avg LTP):");
    for (const sym of syms.slice(0, 20)) {
      const h = state.holdings[sym];
      const ltp = quotes[sym]?.price;
      lines.push(`${sym} ${h.qty} ${h.avg} ${ltp ?? "n/a"}`);
    }
  } else {
    lines.push("Holdings: none");
  }
  return lines.join("\n").slice(0, 2_000);
}

export default function CoachTab() {
  const { state, quotes, index, dispatch, setTab, showTutorial } = useGame();
  const review = useMemo(() => portfolioReview(state, quotes, index), [state, quotes, index]);
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const threadRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Stop any coach request still running when the player leaves this tab.
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat, busy]);

  const add = (...items: Omit<ChatItem, "id">[]) =>
    setChat((c) => [...c, ...items.map((it) => ({ ...it, id: nextId.current++ }) as ChatItem)]);

  const askFaq = (i: number) => {
    const f = FAQ[i];
    add({ kind: "user", content: f.q }, { kind: "builtin", content: f.a });
    dispatch({ type: "coach_used" });
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim().slice(0, MAX_INPUT);
    if (!text || busy) return;
    setInput("");
    const history: CoachMessage[] = [...chat, { id: 0, kind: "user", content: text } as ChatItem]
      .filter((m) => m.kind !== "note")
      .map((m) => ({ role: m.kind === "user" ? "user" : "assistant", content: m.content.slice(0, MAX_INPUT) } as CoachMessage))
      .slice(-10);
    // The API expects the conversation to start with the player.
    while (history.length && history[0].role !== "user") history.shift();
    add({ kind: "user", content: text });
    dispatch({ type: "coach_used" });
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history, context: buildContext(state, quotes) }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (ctrl.signal.aborted) return;
      if (res.ok && data.reply) add({ kind: "ai", content: data.reply });
      else if (res.status === 503) add({ kind: "note", content: "The AI chat isn't switched on yet. The quick questions above still work." });
      else if (res.status === 429) add({ kind: "note", content: "You've asked a lot of questions this hour. Take a short break, then try again. The quick questions above still work." });
      else if (res.status === 400) add({ kind: "note", content: "That message couldn't be sent. Try a shorter question." });
      else add({ kind: "note", content: "The coach is busy right now. Please try again in a minute." });
    } catch {
      if (ctrl.signal.aborted) return;
      add({ kind: "note", content: "Couldn't reach the coach. Check your connection and try again." });
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  };

  return (
    <div className="stack">
      <section className="card" aria-labelledby="coach-review">
        <h2 id="coach-review"><span aria-hidden>🤖</span> Coach&apos;s review</h2>
        <p className="small muted">A quick health check of your practice portfolio.</p>
        <div className={styles.reviewGrid}>
          {review.map((r) => (
            <div key={r.title} className={`${styles.review} ${styles[r.tone]}`}>
              <div className={styles.reviewTitle}><span aria-hidden>{TONE_ICON[r.tone]}</span> {r.title}</div>
              <p className="small">{r.body}</p>
              {state.fills.length === 0 && r.tone === "info" ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => { showTutorial(); setTab("home"); }}>Go to Home</button>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="coach-faq">
        <h2 id="coach-faq">Quick questions</h2>
        <p className="small muted">Tap one for an instant answer.</p>
        <div className={styles.faqGrid}>
          {FAQ.map((f, i) => (
            <button key={f.q} type="button" className={`btn ${styles.faqBtn}`} onClick={() => askFaq(i)} disabled={busy}>
              {f.q}
            </button>
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="coach-chat">
        <h2 id="coach-chat">Ask the coach</h2>
        <p className="small muted">The coach teaches; it doesn&apos;t tell you what to buy.</p>
        <div ref={threadRef} className={styles.thread} role="log" aria-live="polite" aria-label="Chat with the coach">
          {chat.length === 0 && !busy ? (
            <p className="empty small">Ask anything about how the market works, like &quot;What is a P/E ratio?&quot;</p>
          ) : null}
          {chat.map((m) => (
            <div key={m.id} className={`${styles.msg} ${styles[m.kind]}`}>
              {m.kind === "builtin" ? <div className={styles.who}>Coach (built-in answer)</div> : null}
              {m.kind === "ai" ? <div className={styles.who}>Coach</div> : null}
              <p className={styles.text}>{m.content}</p>
            </div>
          ))}
          {busy ? (
            <div className={`${styles.msg} ${styles.ai}`}>
              <span className={styles.srOnly}>Coach is typing</span>
              <span className={styles.typing} aria-hidden><span /><span /><span /></span>
            </div>
          ) : null}
        </div>
        <form className={styles.form} onSubmit={send}>
          <label htmlFor="coach-input" className={styles.srOnly}>Your question</label>
          <input
            id="coach-input"
            className="input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={MAX_INPUT}
            placeholder="Type a question…"
            autoComplete="off"
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>Send</button>
        </form>
        <p className="tiny muted" style={{ marginTop: 8 }}>
          Chats aren&apos;t saved. Don&apos;t share personal details. This is a learning game, not investment advice.
        </p>
      </section>
    </div>
  );
}
