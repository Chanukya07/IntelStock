"use client";
// Risk check: a plain-words risk report for the stocks you hold.
// Daily prices come from /api/returns; the maths lives in lib/risk.ts (buildRiskReport).
// Every number on screen comes with one sentence a beginner can follow.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useGame } from "@/components/GameProvider";
import { STOCK_BY_SYMBOL } from "@/lib/stocks";
import { rupees } from "@/lib/format";
import { buildRiskReport, type Position, type RiskLevel, type RiskReport, type Series } from "@/lib/risk";
import styles from "./RiskPanel.module.css";

interface ReturnsResponse {
  series: Record<string, Series>;
  index: Series;
  missing: string[];
  fetchedAt: number;
}

// Daily prices change once a day, so keep them for 30 minutes per set of symbols.
const CACHE_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; data: ReturnsResponse }>();
// Symbol sets already counted as "reviewed" in this page session.
const reviewed = new Set<string>();

function fresh(key: string): ReturnsResponse | null {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < CACHE_MS ? hit.data : null;
}

const DROPS = [0.05, 0.1, 0.2] as const;

const LEVEL_CLASS: Record<RiskLevel, string> = {
  Low: styles.lvLow,
  Moderate: styles.lvModerate,
  High: styles.lvHigh,
  "Very high": styles.lvVeryHigh,
};

const LEVEL_SENTENCE: Record<RiskLevel, string> = {
  Low: "Your account is fairly calm: small daily swings, and cash or spread-out holdings soften the bumps.",
  Moderate: "Your account has a normal amount of risk for a stock portfolio. Expect some ups and downs.",
  High: "Your account can swing a lot. A bad week in the market, or in your biggest stock, would hurt.",
  "Very high": "Your account is very exposed. A few bad days, or one stock falling, could cause a big loss.",
};

// Fractions (0.05) to percent text ("5.0%").
const pctOf = (f: number, d = 1) => `${(f * 100).toFixed(d)}%`;

const NO_HISTORY = "Not enough shared price history to measure this yet.";

export default function RiskPanel() {
  const { state, quotes, dispatch, openLesson } = useGame();
  const headingId = useId();
  const stressName = useId();
  const [drop, setDrop] = useState<(typeof DROPS)[number]>(0.1);
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: ReturnsResponse; error?: string } | null>(null);

  // The set of held symbols, sorted, is the fetch key.
  const symbols = useMemo(
    () => Object.keys(state.holdings).filter((s) => (state.holdings[s]?.qty ?? 0) > 0).sort(),
    [state.holdings],
  );
  const key = symbols.join(",");

  useEffect(() => {
    if (!key) return;
    if (fresh(key)) return;
    const ctrl = new AbortController();
    const url = `/api/returns?symbols=${symbols.map(encodeURIComponent).join(",")}`;
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = (await res.json()) as ReturnsResponse;
        if (!data || typeof data !== "object" || !data.series || !data.index) throw new Error("bad response");
        cache.set(key, { at: Date.now(), data });
        setResult({ key, data });
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setResult({ key, error: "We couldn't load past prices right now." });
      });
    return () => ctrl.abort();
    // symbols is derived from key, so key is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);

  const data = key ? (result?.key === key && result.data ? result.data : fresh(key)) : null;
  const error = !data && result?.key === key ? result.error ?? null : null;

  // Positions use the live price, or what you paid when there is no live price.
  const positions = useMemo<Position[]>(() => symbols.map((symbol) => {
    const h = state.holdings[symbol];
    const px = quotes[symbol]?.price ?? h.avg;
    return { symbol, sector: STOCK_BY_SYMBOL[symbol]?.sector ?? "Other", value: h.qty * px };
  }), [symbols, state.holdings, quotes]);

  const report = useMemo<RiskReport | null>(() => {
    if (!data) return null;
    try {
      return buildRiskReport({ positions, cash: state.cash, series: data.series, index: data.index });
    } catch {
      return null;
    }
  }, [data, positions, state.cash]);

  // Count the review once per symbol set per page session.
  const dispatched = useRef(reviewed);
  useEffect(() => {
    if (!report || !key || dispatched.current.has(key)) return;
    dispatched.current.add(key);
    dispatch({ type: "risk_reviewed", score: report.score });
  }, [report, key, dispatch]);

  // A report with no stock value (only cash) has nothing to measure: show the "buy a stock" note instead.
  const hasStocks = !!report && report.investedValue > 0;
  // Held stocks the server sent no usable daily prices for. lib/risk.ts treats them like the NIFTY 50.
  const noHistory = useMemo(() => {
    if (!data) return [];
    return symbols.filter((s) => {
      const closes = data.series[s]?.closes ?? [];
      return closes.filter((c) => Number.isFinite(c) && c > 0).length < 2;
    });
  }, [data, symbols]);

  const retry = () => { cache.delete(key); setResult(null); setNonce((n) => n + 1); };

  return (
    <section className={`card ${styles.panel}`} aria-labelledby={headingId} aria-busy={!!key && !report && !error}>
      <div className="spread">
        <h3 id={headingId} style={{ margin: 0 }}>Risk check</h3>
        {report && hasStocks && report.days > 0 && <span className="tiny muted">Based on {report.days} trading days</span>}
      </div>

      {!key || (report && !hasStocks) ? (
        <p className="muted small" style={{ margin: 0 }}>
          Buy a stock to see your risk report. It shows how much you could lose on a bad day, and why.
        </p>
      ) : error ? (
        <div className="callout callout-warn small" role="alert">
          <p style={{ margin: "0 0 8px" }}>{error} Your holdings are safe; only the report is missing.</p>
          <button type="button" className="btn btn-sm" onClick={retry}>Retry</button>
        </div>
      ) : !report ? (
        <Skeleton />
      ) : (
        <Report report={report} noHistory={noHistory} drop={drop} setDrop={setDrop} stressName={stressName} onLesson={() => openLesson("measuring-risk")} />
      )}
    </section>
  );
}

function Skeleton() {
  return (
    <div className={styles.skeleton} aria-label="Loading your risk report">
      <span className={styles.skLine} style={{ width: "60%" }} />
      <span className={styles.skBar} />
      <div className={styles.tiles}>
        {[0, 1, 2, 3].map((i) => <span key={i} className={styles.skTile} />)}
      </div>
      <span className="tiny muted">Loading a year of daily prices…</span>
    </div>
  );
}

function Report({ report: r, noHistory, drop, setDrop, stressName, onLesson }: {
  report: RiskReport;
  noHistory: string[];
  drop: (typeof DROPS)[number];
  setDrop: (d: (typeof DROPS)[number]) => void;
  stressName: string;
  onLesson: () => void;
}) {
  const lv = LEVEL_CLASS[r.level];
  const inv = r.investedValue;
  const stress = r.stress.find((s) => Math.abs(s.drop - drop) < 1e-9) ?? r.stress[0];
  const volRupees = r.volatility * inv;
  const mddRupees = r.maxDrawdown * inv;
  const conc = r.concentration;
  const stocks = conc.weights.slice(0, 5);
  const sectors = conc.sectors.slice(0, 5);
  // Fewer than 2 shared days means no daily returns at all, so the history-based numbers would read 0.
  const hasHistory = r.days > 0;
  const stockPct = Math.round(r.investedShare * 100);
  // lib/risk.ts words the "no price history" warning in jargon; show a plainer one instead.
  const warnings = r.warnings.filter((w) => !w.startsWith("No price history for "));
  if (noHistory.length > 0) {
    const names = noHistory.join(", ");
    const one = noHistory.length === 1;
    warnings.push(
      `We couldn't load past prices for ${names}. For this report we treat ${one ? "it" : "them"} as if ${one ? "it rises and falls" : "they rise and fall"} exactly like the NIFTY 50, the index of 50 large companies.`,
    );
  }

  return (
    <div className="stack">
      {/* Score */}
      <div className={styles.scoreBox}>
        <div className={styles.scoreHead}>
          <span className={`${styles.scoreNum} num ${lv}`}>{r.score}</span>
          <span className="muted small">/ 100</span>
          <span className={`pill ${styles.levelPill} ${lv}`}>{r.level} risk</span>
        </div>
        <div
          className={styles.meter}
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={r.score}
          aria-valuetext={`Risk score ${r.score} out of 100: ${r.level}`}
          aria-label="Risk score"
        >
          <span className={styles.meterMark} style={{ left: `${Math.min(100, Math.max(0, r.score))}%` }} />
        </div>
        <div className={`${styles.meterScale} tiny muted`} aria-hidden>
          <span>Low</span><span>Moderate</span><span>High</span><span>Very high</span>
        </div>
        <p className="small" style={{ margin: 0 }}>
          {LEVEL_SENTENCE[r.level]} {stockPct < 100 && inv > 0
            ? `Stocks are ${stockPct}% of your account; the cash part doesn't move, which lowers the score.`
            : ""}
        </p>
        <details className={`tiny muted ${styles.how}`}>
          <summary>How is this score made?</summary>
          <p>
            We mix four things: how much your stocks swing (40 points), how big your largest holding is (30),
            how strongly you follow the market, called beta (15), and your worst fall in the past year (15).
            Then we scale it by the share of your account that is in stocks, because cash doesn't swing.
          </p>
        </details>
      </div>

      {/* Short data and missing prices show up in r.warnings (lib/risk.ts), rendered below. */}

      {/* Tiles */}
      <div className={styles.tiles}>
        <div className={`card card-tight ${styles.tile}`}>
          <span className="card-title">1-day loss limit (95%)</span>
          <span className={`${styles.tileValue} num`}>{hasHistory ? rupees(r.var95.historicalRupees, 0) : "—"}</span>
          {hasHistory && <span className="tiny muted">Normal-curve estimate {rupees(r.var95.parametricRupees, 0)}</span>}
          <span className="tiny">
            {hasHistory
              ? <>On about 19 out of 20 trading days, based on the past, you&apos;d lose less than {rupees(r.var95.historicalRupees, 0)} ({pctOf(r.var95.historical)} of your stocks).
                  About 1 day in 20 can be worse. This is not a worst case.</>
              : NO_HISTORY}
          </span>
        </div>
        <div className={`card card-tight ${styles.tile}`}>
          <span className="card-title">Volatility (yearly)</span>
          <span className={`${styles.tileValue} num`}>{hasHistory ? pctOf(r.volatility) : "—"}</span>
          <span className="tiny">
            {hasHistory
              ? `How much your stocks swing. In about 2 years out of 3, they'd end within about ${pctOf(r.volatility, 0)} (${rupees(volRupees, 0)}) of where they started, up or down.`
              : NO_HISTORY}
          </span>
        </div>
        <div className={`card card-tight ${styles.tile}`}>
          <span className="card-title">Worst fall in the last year</span>
          <span className={`${styles.tileValue} num ${r.maxDrawdown > 0 ? "down" : ""}`}>
            {!hasHistory ? "—" : r.maxDrawdown > 0 ? `−${pctOf(r.maxDrawdown)}` : pctOf(0)}
          </span>
          <span className="tiny">
            {!hasHistory
              ? NO_HISTORY
              : r.maxDrawdown > 0
                ? `If you had held these same stocks in the same amounts all year, the biggest drop from a high to a low was ${pctOf(r.maxDrawdown)}. Today that would be about ${rupees(mddRupees, 0)}.`
                : "If you had held these same stocks all year, they never fell below an earlier high."}
          </span>
        </div>
        <div className={`card card-tight ${styles.tile}`}>
          <span className="card-title">Beta vs NIFTY 50</span>
          <span className={`${styles.tileValue} num`}>{r.beta == null ? "—" : r.beta.toFixed(2)}</span>
          <span className="tiny">
            {r.beta == null
              ? "Not enough shared price history with the NIFTY 50 to measure this yet."
              : r.beta < 0
                ? `When the NIFTY 50 moves 1%, your stocks have tended to move about ${Math.abs(r.beta).toFixed(2)}% the opposite way.`
                : `When the NIFTY 50 moves 1%, your stocks have tended to move about ${r.beta.toFixed(2)}% the same way. ${
                  r.beta > 1.1 ? "That's more than the market." : r.beta < 0.9 ? "That's calmer than the market." : "That's close to the market."}`}
          </span>
        </div>
      </div>

      {/* Concentration */}
      <div className={styles.block}>
        <h4 className={styles.h4}>How spread out you are</h4>
        <p className="tiny muted" style={{ margin: "0 0 8px" }}>
          Share of your stock money in each holding. Your mix acts like {conc.effectiveN.toFixed(1)} equal-sized stock{conc.effectiveN.toFixed(1) === "1.0" ? "" : "s"}: the higher, the better spread.
        </p>
        <div className={styles.twoCol}>
          <BarList title="Top stocks" limit={0.4} limitText="Over 40% in one stock"
            items={stocks.map((s) => ({ label: s.symbol, weight: s.weight }))} />
          <BarList title="Sectors" limit={0.6} limitText="Over 60% in one sector"
            items={sectors.map((s) => ({ label: s.sector, weight: s.weight }))} />
        </div>
      </div>

      {/* Stress test */}
      <div className={styles.block}>
        <fieldset className={styles.fieldset}>
          <legend className={styles.h4}>What if the market falls?</legend>
          <div className={styles.radios}>
            {DROPS.map((d) => (
              <label key={d} className={styles.radio}>
                <input type="radio" name={stressName} value={d} checked={drop === d} onChange={() => setDrop(d)} />
                <span>{pctOf(d, 0)} fall</span>
              </label>
            ))}
          </div>
        </fieldset>
        {stress && (
          <p className="small" style={{ margin: "8px 0 0" }} aria-live="polite">
            If the NIFTY 50 fell {pctOf(stress.drop, 0)}, you could lose about <strong className="num">{rupees(stress.loss, 0)}</strong>{" "}
            ({pctOf(stress.pctOfTotal)} of your account, {pctOf(stress.pctOfInvested)} of your stocks). We use each stock's beta for this, so it's an estimate, not a forecast.
          </p>
        )}
      </div>

      {/* Explanations */}
      {r.explanations.length > 0 && (
        <div className={styles.block}>
          <h4 className={styles.h4}>What this means</h4>
          <ul className={styles.explain}>
            {r.explanations.map((e, i) => <li key={i} className="small">{e}</li>)}
          </ul>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="stack-sm">
          {warnings.map((w, i) => (
            <p key={i} className="callout callout-warn small" style={{ margin: 0 }}>
              <span aria-hidden>⚠️ </span><span className={styles.sr}>Warning: </span>{w}
            </p>
          ))}
        </div>
      )}

      <div className={styles.foot}>
        <p className="tiny muted" style={{ margin: 0 }}>
          Based on about a year of daily prices. The past doesn't promise the future. Real crashes can be bigger.
        </p>
        <button type="button" className="btn btn-sm" onClick={onLesson}>
          📏 Learn this: “Measuring risk” lesson
        </button>
      </div>
    </div>
  );
}

function BarList({ title, items, limit, limitText }: {
  title: string; items: { label: string; weight: number }[]; limit: number; limitText: string;
}) {
  return (
    <div>
      <div className="tiny muted" style={{ marginBottom: 6, fontWeight: 600 }}>{title}</div>
      <ul className={styles.bars}>
        {items.map((it) => {
          const over = it.weight > limit;
          return (
            <li key={it.label} className={styles.barRow}>
              <div className={styles.barLabel}>
                <span>{it.label}</span>
                <span className={`num ${over ? styles.overText : "muted"}`}>
                  {pctOf(it.weight)}{over && <span className={styles.overTag}> · high</span>}
                </span>
              </div>
              <div className={styles.barTrack} aria-hidden>
                <span className={`${styles.barFill} ${over ? styles.barOver : ""}`} style={{ width: `${Math.min(100, it.weight * 100)}%` }} />
                <span className={styles.barLimit} style={{ left: `${limit * 100}%` }} title={limitText} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="tiny muted" style={{ marginTop: 4 }}>The line marks {pctOf(limit, 0)}.</div>
    </div>
  );
}
