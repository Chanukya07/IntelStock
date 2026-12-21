"use client";
// Stock detail drawer: price, chart, key stats, your position, waiting orders
// and the trade ticket. Opens when a stock is selected anywhere in the app.
import TickNumber from "./TickNumber";
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { useGame } from "@/components/GameProvider";
import PriceChart from "@/components/PriceChart";
import TradeTicket from "@/components/TradeTicket";
import { pendingSellQty, type PendingOrder } from "@/lib/game";
import { INDEX, STOCK_BY_SYMBOL } from "@/lib/stocks";
import { count, istDateTime, istTime, pct, rupees, signedRupees, toneOf } from "@/lib/format";
import { istDate } from "@/lib/marketHours";
import type { Quote } from "@/lib/types";
import styles from "./StockPanel.module.css";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function StockPanel() {
  const { selected, selectStock } = useGame();
  const open = selected != null;
  const drawerRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const downOnOverlay = useRef(false);
  const closeRef = useRef(() => selectStock(null));
  closeRef.current = () => selectStock(null);

  // On open: remember focus, move it into the drawer, lock page scroll,
  // close on Escape and keep Tab inside. On close: put focus back.
  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    drawerRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;   // a child (like the chart) already used this Escape
        e.preventDefault();
        closeRef.current();
        return;
      }
      const drawer = drawerRef.current;
      if (e.key !== "Tab" || !drawer) return;
      const items = Array.from(drawer.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) { e.preventDefault(); drawer.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === drawer)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
      else if (!drawer.contains(active)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      const el = returnTo.current;
      if (el && el.isConnected) el.focus();
    };
  }, [open]);

  if (!selected) return null;

  const onOverlayDown = (e: MouseEvent<HTMLDivElement>) => { downOnOverlay.current = e.target === e.currentTarget; };
  const onOverlayClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && downOnOverlay.current) selectStock(null);
    downOnOverlay.current = false;
  };

  return (
    <div className="overlay" onMouseDown={onOverlayDown} onClick={onOverlayClick}>
      <PanelBody key={selected} symbol={selected} drawerRef={drawerRef} onClose={() => selectStock(null)} />
    </div>
  );
}

function PanelBody({ symbol, drawerRef, onClose }: {
  symbol: string;
  drawerRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const { quotes, index, state, market, cancel, priceError } = useGame();
  const titleId = useId();
  const info = Object.hasOwn(STOCK_BY_SYMBOL, symbol) ? STOCK_BY_SYMBOL[symbol] : undefined;
  const isIndex = !info && symbol === INDEX.symbol;
  const unknown = !info && !isIndex;
  const quote: Quote | undefined = quotes[symbol] ?? (isIndex && index && index.symbol === symbol ? index : undefined);
  const holding = state.holdings[symbol];
  const pending = state.pending.filter((o) => o.symbol === symbol);
  const tone = quote ? toneOf(quote.change) : "flat";

  const asOf = quote
    ? istDate(quote.time) === istDate(Date.now()) ? istTime(quote.time) : istDateTime(quote.time)
    : null;

  return (
    <div ref={drawerRef} className={`drawer ${styles.drawer}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id={titleId} className={styles.title}>{info?.name ?? (isIndex ? INDEX.name : symbol)}</h2>
          <div className="row" style={{ gap: 8 }}>
            <span className={`small ${styles.symbol}`}>{symbol}</span>
            {info ? <span className="pill">{info.sector}</span> : isIndex ? <span className="pill">Index</span> : <span className="pill">Not listed</span>}
          </div>
        </div>
        <button type="button" className={`btn btn-ghost btn-sm ${styles.close}`} onClick={onClose} aria-label="Close stock details">
          ✕
        </button>
      </div>

      <div className="stack">
        {info ? <p className={`muted ${styles.blurb}`}>{info.blurb}</p> : null}

        <div className={styles.priceBlock}>
          {quote ? (
            <>
              <div><TickNumber className="big-number num" value={quote.price} text={rupees(quote.price)} /></div>
              <div className={`num ${tone} ${styles.change}`}>
                {signedRupees(quote.change)} ({pct(quote.changePct)}) <span className="muted small">today</span>
              </div>
              <div className="tiny muted">
                As of {asOf} IST · {market?.label ?? "Market status loading"}. Prices may be delayed by a few minutes.
              </div>
            </>
          ) : (
            <div className="muted">{priceError ?? "Loading the latest price…"}</div>
          )}
        </div>

        <PriceChart symbol={symbol} />

        {quote ? <KeyStats quote={quote} /> : null}

        {holding ? (
          <Position symbol={symbol} qty={holding.qty} avg={holding.avg} price={quote?.price ?? null}
            reserved={pendingSellQty(state, symbol)} />
        ) : null}

        {pending.length ? <PendingList orders={pending} onCancel={cancel} /> : null}

        {info ? (
          <TradeTicket symbol={symbol} />
        ) : isIndex ? (
          <div className="callout small">This is a market index, a scoreboard for many big companies. You can&apos;t buy it directly in this game.</div>
        ) : (
          <div className="callout callout-warn small">This stock is no longer listed in the game, so you can&apos;t trade it here.</div>
        )}
      </div>
    </div>
  );
}

function shareCount(n: number): string {
  if (n >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(2)} L`;
  return count(n);
}

function KeyStats({ quote }: { quote: Quote }) {
  const [explain, setExplain] = useState(false);
  const listId = useId();
  const { price, prevClose, dayLow, dayHigh, low52, high52, volume } = quote;
  const has52 = low52 != null && high52 != null && high52 > low52;
  const pos = has52 ? Math.max(0, Math.min(1, (price - (low52 as number)) / ((high52 as number) - (low52 as number)))) : 0;

  const stats: { label: string; value: string; help: string; extra?: ReactNode }[] = [
    {
      label: "Previous close",
      value: rupees(prevClose),
      help: "The price when the market closed on the last trading day. Today's change is measured from here.",
    },
    {
      label: "Day range",
      value: dayLow != null && dayHigh != null ? `${rupees(dayLow)} – ${rupees(dayHigh)}` : "Not available",
      help: "The lowest and highest prices the stock traded at during the day.",
    },
    {
      label: "52-week range",
      value: has52 ? `${rupees(low52 as number)} – ${rupees(high52 as number)}` : "Not available",
      help: "The lowest and highest prices over the past year. The marker shows where the price is now.",
      extra: has52 ? (
        <div className={styles.rangeBar} role="img"
          aria-label={`The price is ${Math.round(pos * 100)}% of the way from the 52-week low to the 52-week high.`}>
          <span className={styles.rangeFill} style={{ width: `${pos * 100}%` }} />
          <span className={styles.rangeMarker} style={{ left: `${pos * 100}%` }} />
        </div>
      ) : null,
    },
  ];
  if (volume != null) {
    stats.push({
      label: "Volume",
      value: `${shareCount(volume)} shares`,
      help: "How many shares changed hands today. Higher volume means more people are trading it.",
    });
  }

  return (
    <section className="card card-tight" aria-labelledby={`${listId}-h`}>
      <div className="spread" style={{ marginBottom: 8 }}>
        <h3 id={`${listId}-h`} className="card-title" style={{ margin: 0 }}>Key stats</h3>
        <button type="button" className={styles.linkBtn} aria-expanded={explain} aria-controls={listId}
          onClick={() => setExplain((v) => !v)}>
          {explain ? "Hide explanations" : "What's this?"}
        </button>
      </div>
      <dl id={listId} className={styles.stats}>
        {stats.map((s) => (
          <div key={s.label} className={styles.stat}>
            <dt className="tiny muted">{s.label}</dt>
            <dd className="num">{s.value}</dd>
            {s.extra ? <dd className={styles.statExtra}>{s.extra}</dd> : null}
            {explain ? <dd className={`tiny ${styles.help}`}>{s.help}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

function Position({ symbol, qty, avg, price, reserved }: {
  symbol: string; qty: number; avg: number; price: number | null; reserved: number;
}) {
  const invested = qty * avg;
  const value = price != null ? qty * price : null;
  const pnl = value != null ? value - invested : null;
  const pnlPct = pnl != null && invested > 0 ? (pnl / invested) * 100 : null;
  return (
    <section className="card card-tight" aria-label={`Your position in ${symbol}`}>
      <h3 className="card-title">Your position</h3>
      <dl className={styles.stats}>
        <div className={styles.stat}><dt className="tiny muted">Shares</dt><dd className="num">{count(qty)}</dd></div>
        <div className={styles.stat}><dt className="tiny muted">Average price</dt><dd className="num">{rupees(avg)}</dd></div>
        <div className={styles.stat}>
          <dt className="tiny muted">Current value</dt>
          <dd className="num">{value != null ? rupees(value) : "Waiting for price"}</dd>
        </div>
        <div className={styles.stat}>
          <dt className="tiny muted">Profit / loss</dt>
          <dd className={`num ${pnl != null ? toneOf(pnl) : "flat"}`}>
            {pnl != null ? `${signedRupees(pnl)} (${pct(pnlPct ?? 0)})` : "–"}
          </dd>
        </div>
      </dl>
      <p className="tiny muted" style={{ margin: "8px 0 0" }}>
        This profit or loss is on paper until you sell.
        {reserved > 0 ? ` ${count(reserved)} of your shares are set aside for waiting sell orders.` : ""}
      </p>
    </section>
  );
}

function describeOrder(o: PendingOrder): string {
  const side = o.side === "buy" ? "Buy" : "Sell";
  const kind = o.kind === "market" ? "at market price" : o.kind === "limit" ? `limit ${rupees(o.price ?? 0)}` : `stop-loss at ${rupees(o.price ?? 0)}`;
  return `${side} ${count(o.qty)} · ${kind}`;
}

function waitingFor(o: PendingOrder): string {
  if (o.kind === "market") return "Fills when the market opens.";
  if (o.kind === "stop") return `Sells if the price falls to ${rupees(o.price ?? 0)} or lower, at the next available price, which can be lower in a fast fall.`;
  return o.side === "buy"
    ? `Buys when the price is ${rupees(o.price ?? 0)} or lower.`
    : `Sells when the price is ${rupees(o.price ?? 0)} or higher.`;
}

function PendingList({ orders, onCancel }: { orders: PendingOrder[]; onCancel: (id: string) => void }) {
  return (
    <section className="card card-tight" aria-label="Waiting orders">
      <h3 className="card-title" style={{ marginBottom: 2 }}>Waiting orders</h3>
      <p className="tiny muted" style={{ margin: "0 0 8px" }}>Waits until filled or cancelled.</p>
      <ul className={styles.pendingList}>
        {orders.map((o) => (
          <li key={o.id} className={styles.pendingItem}>
            <div>
              <div className="small"><strong>{describeOrder(o)}</strong></div>
              <div className="tiny muted">{waitingFor(o)} Placed {istDateTime(o.placedAt)}{o.amo ? " (market was closed)" : ""}.</div>
            </div>
            <button type="button" className="btn btn-sm"
              aria-label={`Cancel ${o.side} order for ${o.qty} ${o.symbol}`}
              onClick={() => onCancel(o.id)}>
              Cancel
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
