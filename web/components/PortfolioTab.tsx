"use client";
// Portfolio tab: what you own, how it's doing, waiting orders and past trades.
import { useId, useMemo, useState, type ReactNode } from "react";
import { useGame } from "@/components/GameProvider";
import { availableCash, portfolioSummary, reservedCash, round2, type PendingOrder } from "@/lib/game";
import { STOCK_BY_SYMBOL } from "@/lib/stocks";
import { count, istDateTime, pct, rupees, signedRupees, toneOf } from "@/lib/format";
import RiskPanel from "@/components/RiskPanel";
import styles from "./PortfolioTab.module.css";

const HISTORY_PAGE = 20;

const SECTOR_COLORS: Record<string, string> = {
  // Calm, mid-tone colours that read on both the light and dark stone.
  IT: "#6f7fc8", Banking: "#4f9aa8", Finance: "#7aa6c9", Energy: "#c98a5b", FMCG: "#c7b35e",
  Auto: "#b980a6", Pharma: "#5fae8c", Metals: "#9a9fa8", Telecom: "#9a86c7", Infra: "#cf9a6e",
  Consumer: "#c97a78", Cement: "#8ea3b5", Power: "#7fb67a",
  Insurance: "#6aa0b8", Healthcare: "#82b59c", Realty: "#b59a7a", Internet: "#8f8fd0",
  Retail: "#d19a8c", "Capital Goods": "#a3946f", Chemicals: "#a07fb0",
};
const CASH_COLOR = "#b8c2ce";

const KIND_LABEL = { market: "Market", limit: "Limit", stop: "Stop-loss" } as const;

/** A tiny "?" button that shows a plain-words explanation. */
function Explain({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className={styles.q}
        aria-expanded={open}
        aria-controls={id}
        aria-label={`What does ${label} mean?`}
        onClick={() => setOpen((o) => !o)}
      >?</button>
      {open && <p id={id} className={`${styles.explain} small`}>{children}</p>}
    </>
  );
}

function StatCard({ title, value, sub, tone, help }: {
  title: string; value: ReactNode; sub?: ReactNode; tone?: string; help: ReactNode;
}) {
  return (
    <div className={`card card-tight ${styles.stat}`}>
      <div className={styles.statHead}>
        <span className="card-title">{title}</span>
        <Explain label={title}>{help}</Explain>
      </div>
      <div className={`${styles.statValue} num ${tone ?? ""}`}>{value}</div>
      {sub && <div className="tiny muted">{sub}</div>}
    </div>
  );
}

function fillsWhen(o: PendingOrder): string {
  const p = o.price != null ? rupees(o.price) : "";
  if (o.kind === "market") return "Fills at the market price when the market opens.";
  if (o.kind === "stop") return `Sells if the price falls to ${p} or lower.`;
  return o.side === "buy" ? `Buys if the price drops to ${p} or lower.` : `Sells if the price rises to ${p} or higher.`;
}

export default function PortfolioTab() {
  const { state, quotes, index, market, setTab, selectStock, cancel, showTutorial } = useGame();
  const [shown, setShown] = useState(HISTORY_PAGE);

  const summary = useMemo(() => portfolioSummary(state, quotes), [state, quotes]);
  const reserved = useMemo(() => reservedCash(state, quotes), [state, quotes]);
  const available = useMemo(() => availableCash(state, quotes), [state, quotes]);

  const rows = useMemo(() => {
    return Object.entries(state.holdings).map(([symbol, h]) => {
      const info = STOCK_BY_SYMBOL[symbol];
      const ltp = quotes[symbol]?.price ?? null;
      const px = ltp ?? h.avg;
      const value = round2(h.qty * px);
      const cost = round2(h.qty * h.avg);
      const pl = round2(value - cost);
      const plPct = cost > 0 ? (pl / cost) * 100 : 0;
      return {
        symbol, name: info?.name ?? symbol, sector: info?.sector ?? "Other",
        qty: h.qty, avg: h.avg, ltp, value, cost, pl, plPct,
        weight: summary.total > 0 ? (value / summary.total) * 100 : 0,
      };
    }).sort((a, b) => b.value - a.value);
  }, [state.holdings, quotes, summary.total]);

  const sectors = useMemo(() => {
    const by: Record<string, number> = {};
    for (const r of rows) by[r.sector] = (by[r.sector] ?? 0) + r.value;
    const total = summary.total > 0 ? summary.total : 1;
    const parts = Object.entries(by)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({ name, value, share: (value / total) * 100, color: SECTOR_COLORS[name] ?? "#9aa6b5" }));
    if (state.cash > 0) parts.push({ name: "Cash", value: state.cash, share: (state.cash / total) * 100, color: CASH_COLOR });
    return parts;
  }, [rows, state.cash, summary.total]);

  const totalCharges = useMemo(() => round2(state.fills.reduce((s, f) => s + f.charges, 0)), [state.fills]);

  const unrealPct = summary.invested > 0 ? (summary.unrealized / summary.invested) * 100 : 0;
  const n0 = state.benchmark.niftyStart, n1 = index?.price ?? null;
  const niftyPct = n0 && n1 ? ((n1 - n0) / n0) * 100 : null;
  const lead = niftyPct != null ? summary.returnPct - niftyPct : null;

  const hasHoldings = rows.length > 0;
  const hasFills = state.fills.length > 0;

  if (!hasHoldings && !hasFills && state.pending.length === 0) {
    return (
      <div className="stack">
        <h2>Your portfolio</h2>
        <div className={`card ${styles.empty}`}>
          <div className={styles.emptyIcon} aria-hidden>💼</div>
          <h3>Nothing here yet</h3>
          <p className="muted">
            You have {rupees(state.cash, 0)} of practice money ready to use.
            Buy your first stock and it will show up here, with your profit or loss.
          </p>
          <div className="row" style={{ justifyContent: "center" }}>
            <button type="button" className="btn btn-primary" onClick={() => setTab("market")}>Go to Market</button>
            {!state.tutorial.done && (
              <button type="button" className="btn" onClick={() => { showTutorial(); setTab("home"); }}>Try the guided first trade</button>
            )}
          </div>
          {!state.tutorial.done && (
            <p className="tiny muted" style={{ marginTop: 12 }}>
              New here? The guided first trade on Home walks you through it step by step.
            </p>
          )}
        </div>
      </div>
    );
  }

  const topSector = sectors.filter((s) => s.name !== "Cash")[0];
  const stockSectors = sectors.filter((s) => s.name !== "Cash").length;
  let hint: { warn: boolean; text: string };
  if (!hasHoldings) hint = { warn: false, text: "All your money is in cash right now. Cash is safe but doesn't grow." };
  else if (topSector && topSector.share > 50) hint = { warn: true, text: `Over half your portfolio is in ${topSector.name}. If that one sector has a bad day, your whole portfolio feels it. Spreading across sectors lowers that risk.` };
  else if (stockSectors < 3) hint = { warn: false, text: `You own ${stockSectors} sector${stockSectors === 1 ? "" : "s"}. Owning 3 or more spreads your risk (and earns the Diversified badge).` };
  else hint = { warn: false, text: `Nice spread: ${stockSectors} sectors and no single one over half. That's diversification.` };

  const fills = state.fills.slice(0, shown);

  return (
    <div className="stack">
      <div className="spread">
        <h2 style={{ margin: 0 }}>Your portfolio</h2>
        {!summary.priced && hasHoldings && (
          <span className="pill pill-gold" title="Some prices are missing, so we used what you paid for those">Some prices unavailable</span>
        )}
      </div>

      {/* 1. Summary */}
      <section aria-label="Summary" className={styles.stats}>
        <StatCard
          title="Total value"
          value={rupees(summary.total, 0)}
          sub={<span className={toneOf(summary.returnPct)}>{pct(summary.returnPct)} since you started with {rupees(state.startCash, 0)}</span>}
          help="Your cash plus what your shares are worth at today's prices. This is your score."
        />
        <StatCard
          title="Cash"
          value={rupees(state.cash, 0)}
          sub={reserved > 0 ? <>Available: {rupees(available, 0)} ({rupees(reserved, 0)} held for waiting buy orders)</> : "All available to spend"}
          help="Practice money you haven't spent. If you have waiting buy orders, some of it is set aside for them."
        />
        <StatCard
          title="Invested"
          value={rupees(summary.invested, 0)}
          sub={`${rows.length} stock${rows.length === 1 ? "" : "s"} owned`}
          help="What you paid for the shares you still own (quantity × average buy price)."
        />
        <StatCard
          title="Unrealized P&L"
          tone={toneOf(summary.unrealized)}
          value={signedRupees(summary.unrealized, 0)}
          sub={<span className={toneOf(unrealPct)}>{pct(unrealPct)}</span>}
          help="Profit or loss on paper: you haven't sold yet, so it can still change. It becomes real only when you sell."
        />
        <StatCard
          title="Realized P&L"
          tone={toneOf(state.realizedTotal)}
          value={signedRupees(state.realizedTotal, 0)}
          sub="From shares you sold, after charges"
          help="Profit or loss you've locked in by selling. This one won't change with prices."
        />
        <StatCard
          title="You vs Nifty 50"
          tone={lead == null ? undefined : toneOf(lead)}
          value={lead == null ? "—" : `${lead > 0 ? "Ahead" : lead < 0 ? "Behind" : "Level"} ${Math.abs(lead).toFixed(2)}%`}
          sub={niftyPct == null
            ? "Waiting for the Nifty 50 price"
            : <>You {pct(summary.returnPct)} · Nifty {pct(niftyPct)}</>}
          help="The Nifty 50 tracks 50 large companies on the NSE, weighted by size. Comparing with it shows if your picks did better than simply owning those 50 stocks since you started."
        />
      </section>

      {/* 2. Holdings */}
      <section className="card" aria-labelledby="pf-holdings">
        <div className="spread">
          <h3 id="pf-holdings" style={{ margin: 0 }}>Holdings</h3>
          <span className="tiny muted">Tap a stock to see its chart or trade</span>
        </div>
        {hasHoldings ? (
          <div className="table-wrap">
            <table className={`table ${styles.holdings}`}>
              <thead>
                <tr>
                  <th scope="col">Stock</th>
                  <th scope="col" className="right">Qty</th>
                  <th scope="col" className="right">Avg price</th>
                  <th scope="col" className="right" title="Last traded price">Last price</th>
                  <th scope="col" className="right">Value</th>
                  <th scope="col" className="right">P&amp;L</th>
                  <th scope="col" className="right">Share of portfolio</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.symbol} className={styles.clickRow} onClick={() => selectStock(r.symbol)}>
                    <td data-label="Stock">
                      <button
                        type="button"
                        className={styles.stockBtn}
                        onClick={(e) => { e.stopPropagation(); selectStock(r.symbol); }}
                        aria-label={`Open ${r.name}`}
                      >
                        <span className={styles.stockName}>{r.name}</span>
                        <span className="tiny muted">{r.symbol} · {r.sector}</span>
                      </button>
                    </td>
                    <td data-label="Qty" className="right num">{count(r.qty)}</td>
                    <td data-label="Avg price" className="right num">{rupees(r.avg)}</td>
                    <td data-label="Last price" className="right num">
                      {r.ltp != null ? rupees(r.ltp) : <span className="pill pill-gold">price unavailable</span>}
                    </td>
                    <td data-label="Value" className="right num">{rupees(r.value, 0)}</td>
                    <td data-label="P&L" className={`right num ${toneOf(r.pl)}`}>
                      {signedRupees(r.pl, 0)}<span className={`tiny ${styles.block}`}>{pct(r.plPct)}</span>
                    </td>
                    <td data-label="Share of portfolio" className="right num">{r.weight.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={styles.totals}>
                  <th scope="row" data-label="">Total</th>
                  <td data-label="Qty" className={`right num ${styles.hideStacked}`} />
                  <td data-label="Invested" className="right num">{rupees(summary.invested, 0)}</td>
                  <td data-label="" className={`right ${styles.hideStacked}`} />
                  <td data-label="Value" className="right num">{rupees(summary.holdingsValue, 0)}</td>
                  <td data-label="P&L" className={`right num ${toneOf(summary.unrealized)}`}>
                    {signedRupees(summary.unrealized, 0)}<span className={`tiny ${styles.block}`}>{pct(unrealPct)}</span>
                  </td>
                  <td data-label="Share of portfolio" className="right num">
                    {summary.total > 0 ? ((summary.holdingsValue / summary.total) * 100).toFixed(1) : "0.0"}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="muted small" style={{ marginTop: 10 }}>
            You don't own any shares right now.{" "}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTab("market")}>Find a stock</button>
          </p>
        )}
      </section>

      <RiskPanel />

      {/* 3. Sector mix */}
      <section className="card" aria-labelledby="pf-mix">
        <div className={styles.statHead}>
          <h3 id="pf-mix" style={{ margin: 0 }}>Where your money is</h3>
          <Explain label="sector mix">
            A sector is a group of similar businesses, like banks or IT. Owning many sectors means one bad
            sector hurts you less. That's called diversification.
          </Explain>
        </div>
        <div
          className={styles.bar}
          role="img"
          aria-label={sectors.map((s) => `${s.name} ${s.share.toFixed(1)}%`).join(", ")}
        >
          {sectors.filter((s) => s.share > 0).map((s) => (
            <span key={s.name} style={{ width: `${s.share}%`, background: s.color }} title={`${s.name}: ${s.share.toFixed(1)}%`} />
          ))}
        </div>
        <ul className={styles.legend}>
          {sectors.map((s) => (
            <li key={s.name}>
              <span className={styles.swatch} style={{ background: s.color }} aria-hidden />
              <span>{s.name}</span>
              <span className="num muted">{s.share.toFixed(1)}%</span>
              <span className="num tiny muted">{rupees(s.value, 0)}</span>
            </li>
          ))}
        </ul>
        <p className={`callout ${hint.warn ? "callout-warn" : ""} small`} style={{ margin: 0 }}>{hint.text}</p>
      </section>

      {/* 4. Waiting orders */}
      <section className="card" aria-labelledby="pf-pending">
        <h3 id="pf-pending">Waiting orders {state.pending.length > 0 && <span className="pill">{state.pending.length}</span>}</h3>
        <p className="small muted">
          Waiting orders fill on their own while the market is open (9:15 AM to 3:30 PM IST, Monday to Friday),
          once the price reaches your condition.{market && !market.open ? ` ${market.detail}.` : ""}
        </p>
        {state.pending.length === 0 ? (
          <p className="small muted" style={{ margin: 0 }}>No waiting orders. Limit and stop-loss orders you place will show here.</p>
        ) : (
          <ul className={styles.list}>
            {state.pending.map((o) => {
              const info = STOCK_BY_SYMBOL[o.symbol];
              const ltp = quotes[o.symbol]?.price;
              return (
                <li key={o.id} className={styles.item}>
                  <div className={styles.itemMain}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className={`pill ${o.side === "buy" ? "chip-up" : "chip-down"}`}>{o.side === "buy" ? "Buy" : "Sell"}</span>
                      <strong>{count(o.qty)} × {o.symbol}</strong>
                      <span className="pill">{KIND_LABEL[o.kind]}</span>
                      {o.amo && <span className="pill pill-accent">after-hours</span>}
                    </div>
                    <div className="tiny muted">
                      {info?.name ?? o.symbol} · {o.price != null ? `${o.kind === "stop" ? "Trigger" : "Price"} ${rupees(o.price)}` : "At market price"}
                      {" · "}Now {ltp != null ? rupees(ltp) : "price unavailable"} · Placed {istDateTime(o.placedAt)}
                    </div>
                    <div className="tiny">{fillsWhen(o)}</div>
                    {o.amo && (
                      <div className="tiny muted">
                        After-hours means you placed it while the market was closed, so it waits for the next market open.
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => cancel(o.id)}
                    aria-label={`Cancel ${o.side} order for ${o.qty} ${o.symbol}`}
                  >Cancel</button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 5. Trade history */}
      <section className="card" aria-labelledby="pf-history">
        <div className="spread">
          <h3 id="pf-history" style={{ margin: 0 }}>Trade history</h3>
          {hasFills && (
            <span className="small muted">
              Charges paid: <span className="num">{rupees(totalCharges)}</span>
              <Explain label="charges">
                Real brokers and the exchange take small fees on every trade. This game charges 0.1% of the
                trade value so you learn that frequent trading costs money.
              </Explain>
            </span>
          )}
        </div>
        {!hasFills ? (
          <p className="small muted" style={{ marginTop: 10, marginBottom: 0 }}>No trades yet. Your buys and sells will be listed here.</p>
        ) : (
          <>
            <ul className={styles.list}>
              {fills.map((f) => (
                <li key={f.id} className={styles.item}>
                  <div className={styles.itemMain}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className={f.side === "buy" ? "up" : "down"} style={{ fontWeight: 700 }}>
                        {f.side === "buy" ? "Bought" : "Sold"}
                      </span>
                      <strong>{count(f.qty)} × {f.symbol}</strong>
                      <span className="num">@ {rupees(f.price)}</span>
                      {f.kind !== "market" && <span className="pill">{KIND_LABEL[f.kind]}</span>}
                      {f.practice && (
                        <span className="pill pill-gold" title="Filled at the last price while the market was closed">practice fill</span>
                      )}
                    </div>
                    <div className="tiny muted">
                      {istDateTime(f.at)} · Value {rupees(f.qty * f.price, 0)} · Charges {rupees(f.charges)}
                    </div>
                  </div>
                  {f.realized != null && (
                    <div className={`num ${toneOf(f.realized)} ${styles.realized}`}>
                      {signedRupees(f.realized, 0)}
                      <span className="tiny muted">{f.realized >= 0 ? "profit" : "loss"}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {state.fills.length > shown && (
              <button type="button" className="btn btn-sm btn-block" style={{ marginTop: 10 }} onClick={() => setShown((n) => n + HISTORY_PAGE)}>
                Show more ({state.fills.length - shown} older)
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
