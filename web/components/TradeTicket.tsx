"use client";
// Trade ticket: buy or sell one stock with a market, limit or stop-loss order.
// Every number shown here follows the same rules as placeOrder in lib/game.ts.
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useGame } from "@/components/GameProvider";
import CoachTip from "@/components/CoachTip";
import {
  availableCash, chargesFor, CHARGE_RATE, MAX_QTY, pendingSellQty, round2,
  type Fill, type OrderKind, type PendingOrder, type Side,
} from "@/lib/game";
import { count, rupees, signedRupees, toneOf } from "@/lib/format";
import styles from "./TradeTicket.module.css";

const KINDS: { kind: OrderKind; label: string }[] = [
  { kind: "market", label: "Market" },
  { kind: "limit", label: "Limit" },
  { kind: "stop", label: "Stop-loss" },
];

function explain(kind: OrderKind, side: Side): string {
  if (kind === "market") return side === "buy" ? "Buy now at the current price." : "Sell now at the current price.";
  if (kind === "limit") return side === "buy" ? "Buy only at this price or lower." : "Sell only at this price or higher.";
  return "If the price falls to your trigger, your shares are sold at the next available price, which can be lower in a fast fall.";
}

/** Same fill rule as the engine. */
function wouldFill(side: Side, kind: OrderKind, price: number | null, px: number): boolean {
  if (kind === "market") return true;
  if (price == null) return false;
  if (kind === "limit") return side === "buy" ? px <= price : px >= price;
  return side === "sell" && px <= price;
}

const tick = (n: number) => Math.round(n * 20) / 20;   // NSE prices move in steps of ₹0.05

/** A sensible starting price for each order type, near the current price. */
function suggestedPrice(kind: OrderKind, side: Side, px: number): number {
  if (kind === "stop") return tick(px * 0.95);
  return tick(side === "buy" ? px * 0.99 : px * 1.01);
}

type Done = { kind: "fill"; fill: Fill } | { kind: "pending"; order: PendingOrder };

export default function TradeTicket({ symbol }: { symbol: string }) {
  const { state, quotes, market, order, setTab, selectStock } = useGame();
  const uid = useId();
  const [side, setSide] = useState<Side>("buy");
  const [kind, setKind] = useState<OrderKind>("market");
  const [qtyText, setQtyText] = useState("1");
  const [priceText, setPriceText] = useState("");
  const [practice, setPractice] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  // Double-submit lock: stays on until an input changes or 1 second passes.
  const lockRef = useRef(false);
  const [locked, setLocked] = useState(false);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlock = () => {
    if (lockTimer.current) { clearTimeout(lockTimer.current); lockTimer.current = null; }
    lockRef.current = false;
    setLocked(false);
  };
  useEffect(() => () => { if (lockTimer.current) clearTimeout(lockTimer.current); }, []);

  const quote = quotes[symbol];
  const px = quote?.price ?? null;
  const marketOpen = !!market?.open;
  const closed = market != null && !market.open;
  const practiceFill = closed && practice;

  const qty = Number(qtyText);
  const qtyValid = qtyText.trim() !== "" && Number.isInteger(qty) && qty >= 1 && qty <= MAX_QTY;
  const priceNum = kind === "market" ? null : Number(priceText);
  const priceValid = kind === "market" || (priceText.trim() !== "" && Number.isFinite(priceNum) && (priceNum as number) > 0);

  const owned = state.holdings[symbol]?.qty ?? 0;
  const avg = state.holdings[symbol]?.avg ?? 0;
  const reservedShares = pendingSellQty(state, symbol);
  const freeShares = Math.max(0, owned - reservedShares);
  const cash = availableCash(state, quotes);

  // The engine checks cash at the limit/trigger price, or the live price for market orders.
  const checkPx = kind === "market" ? px : priceValid ? (priceNum as number) : null;
  const fillsNow = px != null && (marketOpen || practiceFill) && wouldFill(side, kind, priceValid ? priceNum : null, px);
  // What you'd most likely pay or get: the live price if it fills now, else your price.
  const estPx = fillsNow ? px : checkPx;

  function maxQty(): number {
    if (side === "sell") return Math.min(MAX_QTY, freeShares);
    if (checkPx == null || checkPx <= 0) return 0;
    let q = Math.min(MAX_QTY, Math.floor(cash / (checkPx * (1 + CHARGE_RATE))));
    while (q > 0 && q * checkPx + chargesFor(q * checkPx) > cash + 1e-6) q--;
    return Math.max(0, q);
  }
  const max = maxQty();

  const value = qtyValid && estPx != null ? round2(qty * estPx) : null;
  const charges = value != null ? chargesFor(value) : null;
  const total = value != null && charges != null ? (side === "buy" ? round2(value + charges) : round2(value - charges)) : null;
  const estRealized = side === "sell" && value != null && charges != null && owned > 0 && qtyValid
    ? round2(((estPx as number) - avg) * qty - charges) : null;

  // Same checks as placeOrder, so the button is only live when the order can go through.
  // problemField says which input the problem is about, for aria-invalid.
  let problem: string | null = null;
  let problemField: "qty" | "price" | null = null;
  if (!qtyValid) {
    problem = qty > MAX_QTY ? `You can trade at most ${count(MAX_QTY)} shares at once.` : "Enter a whole number of shares, 1 or more.";
    problemField = "qty";
  } else if (!priceValid) {
    problem = kind === "limit" ? "Enter a limit price above ₹0." : "Enter a trigger price above ₹0.";
    problemField = "price";
  } else if (kind === "stop" && px != null && (priceNum as number) >= px) {
    problem = `Set the trigger below the current price (${rupees(px)}).`;
    problemField = "price";
  } else if (kind === "market" && px == null) problem = "Waiting for a live price. Try again in a moment.";
  else if (side === "sell" && qty > freeShares) {
    problem = owned === 0
      ? `You don't own any ${symbol} shares yet. Buy some first.`
      : `You can sell up to ${count(freeShares)} shares${reservedShares > 0 ? " (others are in waiting orders)" : ""}.`;
    problemField = "qty";
  } else if (side === "buy" && checkPx != null) {
    const est = qty * checkPx;
    if (est + chargesFor(est) > cash + 1e-6) {
      problem = max > 0 ? `Not enough cash. You can afford up to ${count(max)} shares.` : "Not enough cash for even 1 share.";
      problemField = "qty";
    }
  }

  const resetPrice = (k: OrderKind, s: Side = side) => {
    if (k !== "market") setPriceText(px != null ? suggestedPrice(k, s, px).toFixed(2) : "");
  };
  // Any change to the order clears the last error and lifts the double-submit lock.
  const changed = () => { setError(null); unlock(); };
  const chooseSide = (s: Side) => {
    setSide(s);
    changed();
    if (s === "buy" && kind === "stop") setKind("market");
    else resetPrice(kind, s);
  };
  const chooseKind = (k: OrderKind) => {
    setKind(k);
    changed();
    resetPrice(k);
  };
  const setQty = (n: number) => { setQtyText(String(Math.max(1, Math.min(MAX_QTY, n)))); changed(); };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;
    if (problem) { setError(problem); return; }
    lockRef.current = true;
    setLocked(true);
    if (lockTimer.current) clearTimeout(lockTimer.current);
    lockTimer.current = setTimeout(unlock, 1000);
    setDone(null);
    const r = order({ symbol, side, kind, qty, price: kind === "market" ? null : (priceNum as number) }, practiceFill);
    if (!r.ok) { setError(r.error ?? "The order didn't go through."); return; }
    setError(null);
    setQtyText("1");
    if (r.fill) setDone({ kind: "fill", fill: r.fill });
    else if (r.pending) setDone({ kind: "pending", order: r.pending });
  };

  const verb = side === "buy" ? "Buy" : "Sell";
  const qtyLabel = qtyValid ? count(qty) : "";
  const submitLabel = kind === "stop"
    ? `Set stop-loss${qtyLabel ? ` for ${qtyLabel} ${symbol}` : ""}`
    : `${verb}${qtyLabel ? ` ${qtyLabel}` : ""} ${symbol}`;
  const disabled = !!problem || locked;
  const errId = `${uid}-err`;
  const probId = `${uid}-prob`;
  const showTutorialNext = done?.kind === "fill" && !state.tutorial.done && state.tutorial.step === 3;

  return (
    <section className={`card ${styles.ticket}`} aria-labelledby={`${uid}-h`}>
      <div className="spread">
        <h3 id={`${uid}-h`} style={{ margin: 0 }}>Trade {symbol}</h3>
        <span className="pill pill-gold">Practice money</span>
      </div>

      <form onSubmit={onSubmit} className="stack" noValidate>
        <div className={styles.sides} role="group" aria-label="Buy or sell">
          <button type="button" aria-pressed={side === "buy"} className={`${styles.side} ${side === "buy" ? styles.buyOn : ""}`}
            onClick={() => chooseSide("buy")}>Buy</button>
          <button type="button" aria-pressed={side === "sell"} className={`${styles.side} ${side === "sell" ? styles.sellOn : ""}`}
            onClick={() => chooseSide("sell")}>Sell</button>
        </div>

        <div className="stack-sm">
          <span className="small muted" id={`${uid}-type`}>Order type</span>
          <div className={`segmented ${styles.kinds}`} role="group" aria-labelledby={`${uid}-type`}>
            {KINDS.filter((k) => k.kind !== "stop" || side === "sell").map((k) => (
              <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => chooseKind(k.kind)}>{k.label}</button>
            ))}
          </div>
          <p className={`small ${styles.explain}`}>{explain(kind, side)}</p>
        </div>

        <div className="stack-sm">
          <label className="field" htmlFor={`${uid}-qty`}>Quantity (shares)</label>
          <div className={styles.qtyRow}>
            <button type="button" className="btn btn-sm" aria-label="One share fewer" disabled={!qtyValid || qty <= 1}
              onClick={() => setQty((qtyValid ? qty : 1) - 1)}>−</button>
            <input id={`${uid}-qty`} className={`input num ${styles.qtyInput}`} type="number" inputMode="numeric"
              min={1} max={MAX_QTY} step={1} value={qtyText}
              aria-describedby={`${uid}-hold ${probId} ${errId}`}
              aria-invalid={problemField === "qty"}
              onChange={(e) => { setQtyText(e.target.value); changed(); }} />
            <button type="button" className="btn btn-sm" aria-label="One share more" disabled={qtyValid && qty >= MAX_QTY}
              onClick={() => setQty((qtyValid ? qty : 0) + 1)}>+</button>
          </div>
          <div className={styles.chips} role="group" aria-label="Quick quantity">
            {[1, 5, 10].map((n) => (
              <button key={n} type="button" className={styles.chip} aria-pressed={qtyValid && qty === n} onClick={() => setQty(n)}>{n}</button>
            ))}
            <button type="button" className={styles.chip} disabled={max < 1}
              title={side === "buy" ? "The most you can buy with your available cash" : "All the shares you can sell"}
              onClick={() => setQty(max)}>Max{max >= 1 ? ` (${count(max)})` : ""}</button>
          </div>
          <p id={`${uid}-hold`} className="tiny muted" style={{ margin: 0 }}>
            {side === "buy"
              ? <>Available cash: <span className="num">{rupees(cash)}</span></>
              : <>You own <span className="num">{count(owned)}</span> shares{reservedShares > 0 ? <>, {count(freeShares)} free to sell</> : null}.</>}
          </p>
        </div>

        {kind !== "market" ? (
          <div className="stack-sm">
            <label className="field" htmlFor={`${uid}-px`}>{kind === "limit" ? "Limit price (₹)" : "Trigger price (₹)"}</label>
            <input id={`${uid}-px`} className="input num" type="number" inputMode="decimal" min={0.05} step={0.05}
              value={priceText} aria-describedby={`${uid}-pxhint ${probId} ${errId}`}
              aria-invalid={problemField === "price"}
              onChange={(e) => { setPriceText(e.target.value); changed(); }} />
            <p id={`${uid}-pxhint`} className="tiny muted" style={{ margin: 0 }}>
              {px != null ? <>Current price: <span className="num">{rupees(px)}</span>. </> : null}
              {kind === "stop" ? "Pick a level below the current price." : side === "buy" ? "Pick a price at or below what you want to pay." : "Pick a price at or above what you want to get."}
              {px != null ? (
                <> <button type="button" className={styles.linkBtn} onClick={() => { resetPrice(kind); changed(); }}>Use a suggested price</button></>
              ) : null}
            </p>
          </div>
        ) : null}

        {closed ? (
          <div className="callout callout-warn stack-sm">
            <strong>The market is closed</strong>
            <span className="small">{market?.detail}</span>
            <label className={`small ${styles.check}`}>
              <input type="checkbox" checked={practice} aria-describedby={`${uid}-practice`}
                onChange={(e) => { setPractice(e.target.checked); changed(); }} />
              Practice fill: trade now at the last price
            </label>
            <span id={`${uid}-practice`} className="tiny muted">
              {practice
                ? "Practice fills let you learn any time. Real markets only trade 9:15 AM to 3:30 PM IST on weekdays. Untick to queue the order for the next market open."
                : "Your order will wait and fill when the market opens, like a real after-market order."}
            </span>
          </div>
        ) : null}

        <div className={styles.summary}>
          <div className={styles.line}><span className="muted">Estimated value</span><span className="num">{value != null ? rupees(value) : "–"}</span></div>
          <div className={styles.line}>
            <span className="muted">Charges <span className="tiny">(0.1% simulated charges)</span></span>
            <span className="num">{charges != null ? rupees(charges) : "–"}</span>
          </div>
          <div className={`${styles.line} ${styles.total}`}>
            <span>{side === "buy" ? "Total you pay" : "Total you get"}</span>
            <span className="num">{total != null ? rupees(total) : "–"}</span>
          </div>
          {estRealized != null ? (
            <div className={styles.line}>
              <span className="muted">Estimated profit / loss</span>
              <span className={`num ${toneOf(estRealized)}`}>{signedRupees(estRealized)}</span>
            </div>
          ) : null}
          {!problem ? (
            <p className="tiny muted" style={{ margin: "6px 0 0" }}>
              {fillsNow
                ? kind === "market"
                  ? `Fills right away at about ${rupees(px as number)}${practiceFill ? " (practice fill)" : ""}.`
                  : `The price is already past your level, so this fills right away at about ${rupees(px as number)}.`
                : closed
                  ? kind === "market"
                    ? "This order will wait and fill when the market opens."
                    : "This order will wait. It can only fill while the market is open and the price reaches your level."
                  : kind === "stop"
                    ? "This order waits. It sells only if the price falls to your trigger."
                    : "This order waits until the price reaches your level."}
            </p>
          ) : null}
        </div>

        <div>
          <p id={probId} className={`small ${styles.problem}`}>{problem ?? ""}</p>
          <p id={errId} className={`small ${styles.error}`} aria-live="assertive">{error && error !== problem ? error : ""}</p>
          <button type="submit" className={`btn btn-block ${side === "buy" ? "btn-buy" : "btn-sell"} ${styles.submit}`} disabled={disabled}
            aria-describedby={`${probId} ${errId}`}>
            {submitLabel}
          </button>
        </div>
        <p className="tiny muted" style={{ margin: 0, textAlign: "center" }}>Virtual money only. No real trade is placed.</p>
      </form>

      <div role="status" aria-live="polite" className={styles.result}>
        {done ? (
          <div className={`callout ${styles.done}`}>
            {done.kind === "fill" ? <FillText fill={done.fill} /> : <PendingText order={done.order} />}
            {showTutorialNext ? (
              <div style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-primary btn-sm"
                  onClick={() => { selectStock(null); setTab("portfolio"); }}>
                  Open my portfolio
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {done?.kind === "fill" ? <CoachTip key={done.fill.id} fillId={done.fill.id} /> : null}
    </section>
  );
}

function FillText({ fill }: { fill: Fill }) {
  const did = fill.side === "buy" ? "Bought" : "Sold";
  return (
    <>
      <strong>🎉 {did} {count(fill.qty)} {fill.symbol} at {rupees(fill.price)}.</strong>{" "}
      <span className="small">Charges: {rupees(fill.charges)}.{fill.practice ? " This was a practice fill at the last price." : ""}</span>
      {fill.realized != null ? (
        <div className="small">
          {fill.realized >= 0 ? "You made " : "You lost "}
          <span className={`num ${toneOf(fill.realized)}`}>{rupees(Math.abs(fill.realized))}</span> on this sale, after charges.
        </div>
      ) : null}
    </>
  );
}

function PendingText({ order: o }: { order: PendingOrder }) {
  const p = rupees(o.price ?? 0);
  let text: string;
  if (o.kind === "market") text = `Order placed. It will fill when the market opens.`;
  else if (o.kind === "stop") text = `Stop-loss set. If the price falls to ${p}, your ${count(o.qty)} shares will be sold at the next available price, which can be lower in a fast fall.`;
  else text = `Order placed, waiting for the price. It will ${o.side} ${count(o.qty)} ${o.symbol} at ${p} or ${o.side === "buy" ? "lower" : "higher"}.`;
  return (
    <>
      <strong>✅ {text}</strong>
      <div className="small muted">It waits until filled or cancelled. You can see or cancel it under Waiting orders above.</div>
    </>
  );
}
