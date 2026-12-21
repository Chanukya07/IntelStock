"use client";
// Home: the game dashboard. Portfolio, you vs Nifty, level, missions,
// top movers, recent badges and quick actions.
import { useState } from "react";
import { useCountUp } from "./motion";
import BudgetPicker, { budgetLabel } from "@/components/BudgetPicker";
import { useGame } from "@/components/GameProvider";
import TutorialCard from "@/components/TutorialCard";
import {
  BADGES, availableCash, levelFor, missionsFor, portfolioSummary,
} from "@/lib/game";
import { STOCK_BY_SYMBOL } from "@/lib/stocks";
import { compactRupees, count, pct, rupees, signedRupees, toneOf } from "@/lib/format";
import { istDate } from "@/lib/marketHours";
import type { Quote } from "@/lib/types";
import styles from "./HomeTab.module.css";

const BADGE_BY_ID = Object.fromEntries(BADGES.map((b) => [b.id, b]));

export default function HomeTab() {
  const { state, quotes, index, market, priceError, setTab, selectStock, tutorialHidden } = useGame();

  const summary = portfolioSummary(state, quotes);
  const shownTotal = useCountUp(summary.total);
  const gain = summary.total - state.startCash;
  const cash = availableCash(state, quotes);
  const lvl = levelFor(state.xp);

  // You vs Nifty
  const n0 = state.benchmark.niftyStart;
  const n1 = index?.price ?? null;
  const niftyPct = n0 && n1 ? ((n1 - n0) / n0) * 100 : null;
  const lead = niftyPct == null ? null : summary.returnPct - niftyPct;
  const hasHoldings = Object.keys(state.holdings).length > 0;

  // Missions (reset at midnight IST)
  const today = istDate(Date.now());
  const missions = missionsFor(today);
  const doneIds = state.missions.date === today ? state.missions.done : [];
  const doneCount = missions.filter((m) => doneIds.includes(m.id)).length;

  // Top movers
  const list = Object.values(quotes).filter((q): q is Quote => !!q && Number.isFinite(q.changePct) && !!STOCK_BY_SYMBOL[q.symbol]);
  const sorted = [...list].sort((a, b) => b.changePct - a.changePct);
  const gainers = sorted.filter((q) => q.changePct > 0).slice(0, 3);
  const losers = sorted.filter((q) => q.changePct < 0).reverse().slice(0, 3);

  // Recent badges
  const recent = Object.entries(state.badges)
    .filter(([id]) => BADGE_BY_ID[id])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => BADGE_BY_ID[id]);

  const [picking, setPicking] = useState(false);
  const openPicker = () => {
    setPicking(true);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="stack">
      <section className={styles.hero}>
        <h2 className={styles.heroTitle}>Learn the stock market by playing</h2>
        <p className="muted">
          You started with <strong className={styles.gold}>{budgetLabel(state.startCash)}</strong> of practice money to trade real NSE stocks at real market prices (may be delayed by a few minutes).
          No real money, no real risk. Just learning.
          {!picking && (
            <button type="button" className={`btn btn-ghost btn-sm ${styles.changeBudget}`} onClick={openPicker}>
              Change budget
            </button>
          )}
        </p>
      </section>

      {picking && <BudgetPicker onDone={() => setPicking(false)} />}

      {!tutorialHidden && <TutorialCard />}

      <div className="grid-2">
        {/* Portfolio value */}
        <section className="card" aria-labelledby="h-value">
          <h2 id="h-value" className="card-title">Portfolio value</h2>
          <div className="big-number">{compactRupees(shownTotal)}</div>
          <div className={`row ${styles.tight}`}>
            <span className={`${styles.delta} ${gain > 0 ? styles.deltaUp : gain < 0 ? styles.deltaDown : ""}`}>
              {gain > 0 ? "▲" : gain < 0 ? "▼" : "•"} {signedRupees(gain, 0)} ({pct(summary.returnPct)})
            </span>
            <span className="small muted">since you started</span>
          </div>
          <div className={styles.statRow}>
            <div><div className="tiny muted">Cash available</div><div className="num">{rupees(cash, 0)}</div></div>
            <div><div className="tiny muted">In stocks</div><div className="num">{rupees(summary.holdingsValue, 0)}</div></div>
          </div>
          {!summary.priced && <p className="tiny muted">Some holdings use your buy price until live prices load.</p>}
        </section>

        {/* You vs Nifty */}
        <section className="card" aria-labelledby="h-nifty">
          <h2 id="h-nifty" className="card-title">You vs Nifty 50</h2>
          {niftyPct == null ? (
            <p className="muted small">
              {n0 == null ? "We'll start tracking the Nifty 50 as soon as live prices load." : "Waiting for the latest Nifty 50 price…"}
            </p>
          ) : (
            <>
              <div className={styles.versus}>
                <div>
                  <div className="tiny muted">You</div>
                  <div className={`${styles.vsNum} ${toneOf(summary.returnPct)}`}>{pct(summary.returnPct)}</div>
                </div>
                <div className={styles.vsMid} aria-hidden>vs</div>
                <div>
                  <div className="tiny muted">Nifty 50</div>
                  <div className={`${styles.vsNum} ${toneOf(niftyPct)}`}>{pct(niftyPct)}</div>
                </div>
              </div>
              <p className="small">
                {!hasHoldings ? <>Buy stocks to race the Nifty.</>
                  : lead != null && lead > 0.005 ? <>🏆 You're ahead of the market by <strong className="up">{lead.toFixed(2)}%</strong>.</>
                  : lead != null && lead < -0.005 ? <>The market is ahead by <strong className="down">{Math.abs(lead).toFixed(2)}%</strong>. Keep learning!</>
                  : <>You and the market are level right now.</>}
              </p>
              <p className="tiny muted">
                The Nifty 50 tracks 50 big Indian companies. Beating it is hard, even for experts.
              </p>
            </>
          )}
        </section>

        {/* Level */}
        <section className="card" aria-labelledby="h-level">
          <h2 id="h-level" className="card-title">Your level</h2>
          <div className="spread">
            <div className="row">
              <span className={styles.levelBadge} aria-hidden>{lvl.level}</span>
              <div>
                <div className={styles.levelTitle}>Level {lvl.level} · {lvl.title}</div>
                <div className="small muted num">{count(state.xp)} XP</div>
              </div>
            </div>
            <span className="pill pill-gold" title="Days in a row you've played">
              🔥 {state.streak.count} day{state.streak.count === 1 ? "" : "s"}
            </span>
          </div>
          <div
            className={`progress ${styles.levelBar}`}
            role="progressbar"
            aria-label="Progress to next level"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lvl.progress * 100)}
          >
            <span style={{ width: `${Math.round(lvl.progress * 100)}%` }} />
          </div>
          <p className="tiny muted">
            {lvl.next ? `${count(lvl.next.xp - state.xp)} XP to level ${lvl.level + 1}: ${lvl.next.title}` : "Top level reached. You're a Market Master! 👑"}
          </p>
        </section>

        {/* Missions */}
        <section className="card" aria-labelledby="h-missions">
          <div className="spread">
            <h2 id="h-missions" className="card-title">Today's missions</h2>
            <span className={`pill ${doneCount === missions.length ? "pill-gold" : ""}`}>{doneCount}/{missions.length} done</span>
          </div>
          <ul className={styles.missions}>
            {missions.map((m) => {
              const done = doneIds.includes(m.id);
              return (
                <li key={m.id} className={done ? styles.missionDone : ""}>
                  <span className={styles.tick} aria-hidden>{done ? "✓" : ""}</span>
                  <span className={styles.missionText}>
                    {m.text}
                    <span className={styles.srOnly}>{done ? " (done)" : " (not done yet)"}</span>
                  </span>
                  <span className="pill pill-accent">+{m.xp} XP</span>
                </li>
              );
            })}
          </ul>
          <p className="tiny muted">
            {doneCount === missions.length ? "🎉 All done for today! " : ""}Missions reset at midnight IST.
          </p>
        </section>

        {/* Top movers */}
        <section className="card" aria-labelledby="h-movers">
          <div className="spread">
            <h2 id="h-movers" className="card-title">Top movers today</h2>
            {market && <span className="tiny muted">{market.label}</span>}
          </div>
          {priceError && <p className="small callout callout-warn">{priceError}</p>}
          {list.length === 0 ? (
            !priceError && <p className="muted small">Loading live prices…</p>
          ) : (
            <div className={styles.movers}>
              <MoverList title="📈 Gainers" items={gainers} empty="No gainers yet today." onPick={selectStock} />
              <MoverList title="📉 Losers" items={losers} empty="No losers yet today." onPick={selectStock} />
            </div>
          )}
          <p className="tiny muted">Tap a stock to see its chart. % change is vs yesterday's close.</p>
        </section>

        {/* Recent badges */}
        <section className="card" aria-labelledby="h-badges">
          <div className="spread">
            <h2 id="h-badges" className="card-title">Recent badges</h2>
            <span className="tiny muted">{Object.keys(state.badges).length} of {BADGES.length}</span>
          </div>
          {recent.length === 0 ? (
            <p className="muted small">No badges yet. Make your first trade to earn 🎯 First Trade!</p>
          ) : (
            <ul className={styles.badges}>
              {recent.map((b) => (
                <li key={b.id}>
                  <span className={styles.badgeIcon} aria-hidden>{b.icon}</span>
                  <div>
                    <div className={styles.badgeName}>{b.name}</div>
                    <div className="tiny muted">{b.desc}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button className="btn btn-sm" onClick={() => setTab("badges")}>See all badges →</button>
        </section>
      </div>

      {/* Quick actions */}
      <section aria-labelledby="h-quick">
        <h2 id="h-quick" className="card-title">Quick actions</h2>
        <div className={styles.quick}>
          <button className={`card ${styles.quickBtn}`} onClick={() => setTab("market")}>
            <span className={styles.quickIcon} aria-hidden>📈</span>
            <span><strong>Explore market</strong><br /><span className="small muted">Browse stock prices</span></span>
          </button>
          <button className={`card ${styles.quickBtn}`} onClick={() => setTab("learn")}>
            <span className={styles.quickIcon} aria-hidden>📚</span>
            <span><strong>Learn the basics</strong><br /><span className="small muted">Short lessons with quizzes</span></span>
          </button>
          <button className={`card ${styles.quickBtn}`} onClick={() => setTab("coach")}>
            <span className={styles.quickIcon} aria-hidden>🤖</span>
            <span><strong>Ask the coach</strong><br /><span className="small muted">Questions in plain English</span></span>
          </button>
        </div>
      </section>

      <div className={styles.footer}>
        <button className="btn btn-ghost btn-sm" onClick={openPicker}>↺ Start over</button>
      </div>
    </div>
  );
}

function MoverList({ title, items, empty, onPick }: {
  title: string; items: Quote[]; empty: string; onPick: (symbol: string) => void;
}) {
  return (
    <div>
      <h3 className={`small ${styles.moverHead}`}>{title}</h3>
      {items.length === 0 ? (
        <p className="tiny muted">{empty}</p>
      ) : (
        <ul className={styles.moverList}>
          {items.map((q) => {
            const info = STOCK_BY_SYMBOL[q.symbol];
            return (
              <li key={q.symbol}>
                <button
                  className={styles.mover}
                  onClick={() => onPick(q.symbol)}
                  aria-label={`${info?.name ?? q.symbol}, ${rupees(q.price)}, ${pct(q.changePct)} today. Open details`}
                >
                  <span className={styles.moverName}>
                    <strong>{q.symbol}</strong>
                    <span className="tiny muted">{info?.name ?? ""}</span>
                  </span>
                  <span className={styles.moverRight}>
                    <span className="small num">{rupees(q.price)}</span>
                    <span className={`tiny num ${toneOf(q.changePct)}`}>{pct(q.changePct)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
