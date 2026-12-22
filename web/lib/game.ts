// The game engine: pure functions over a plain GameState object.
// No React and no browser APIs here, so it is easy to unit test.
import { STOCK_BY_SYMBOL } from "./stocks";
import type { Quote } from "./types";
import { LESSON_IDS } from "./lessonMeta";
import { istDate } from "./marketHours";
import { rupees } from "./format";

export const START_CASH = 1_000_000;          // ₹10 lakh, the default budget
/** Players can pick their own starting budget within these limits (whole rupees). */
export const MIN_BUDGET = 1_000;              // ₹1,000
export const MAX_BUDGET = 1_000_000_000;      // ₹100 crore
export const BUDGET_PRESETS = [10_000, 100_000, 1_000_000, 10_000_000] as const;

/** A usable starting budget in whole rupees, or null when out of range or not a number. */
export function validBudget(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= MIN_BUDGET && r <= MAX_BUDGET ? r : null;
}
export const CHARGE_RATE = 0.001;             // 0.1% per trade, a simple stand-in for real charges
export const MAX_QTY = 100_000;
export const DAILY_TRADE_XP_CAP = 3;           // trades per day that earn XP
export const XP = { visit: 10, trade: 15, lesson: 40, perfectQuiz: 20 } as const;

export type Side = "buy" | "sell";
export type OrderKind = "market" | "limit" | "stop";

export interface Holding { qty: number; avg: number; firstBought: number }
export interface PendingOrder {
  id: string; symbol: string; side: Side; kind: OrderKind; qty: number;
  price: number | null;      // limit price or stop trigger
  placedAt: number; amo: boolean;
  refPrice?: number;         // last price when the order was placed (reserves cash if no quote later)
}
export interface Fill {
  id: string; symbol: string; side: Side; kind: OrderKind; qty: number;
  price: number; charges: number; at: number;
  practice: boolean;         // filled at last price while the market was closed
  realized: number | null;   // profit or loss on a sell, after charges
  waited?: boolean;          // true only for fills made by processPending (the order waited)
}
export interface Stats {
  limitPlaced: number; stopPlaced: number; amoPlaced: number;
  chartsViewed: number; coachUsed: number; tradeXpDate: string; tradeXpCount: number;
  riskReviews: number;       // times the risk report was opened
}
export interface GameState {
  version: 1;
  createdAt: number;
  startCash: number;                       // the budget this game started with
  cash: number;
  holdings: Record<string, Holding>;
  pending: PendingOrder[];
  fills: Fill[];
  realizedTotal: number;
  xp: number;
  badges: Record<string, number>;          // badge id -> time earned
  lessonsDone: Record<string, { at: number; score: number; total: number }>;
  missions: { date: string; done: string[] };
  streak: { last: string; count: number };
  tutorial: { step: number; done: boolean; dismissed: boolean };
  benchmark: { niftyStart: number | null; startedAt: number | null };
  stats: Stats;
  nextId: number;
}

export type GameEvent =
  | { type: "visit" }
  | { type: "tutorial_start" }
  | { type: "tutorial_dismiss" }
  | { type: "stock_selected"; symbol: string }
  | { type: "chart_viewed"; symbol: string }
  | { type: "portfolio_opened" }
  | { type: "coach_used" }
  | { type: "lesson_done"; id: string; score: number; total: number }
  | { type: "order_placed"; order: PendingOrder | null; kind: OrderKind; amo: boolean }
  | { type: "trade"; fill: Fill; newSector: boolean }
  | { type: "risk_reviewed"; score: number };

export interface Note { kind: "xp" | "badge" | "level" | "mission" | "info" | "error"; text: string }

// ---------- setup and persistence ----------

export function initialState(now: number, budget: number = START_CASH): GameState {
  const startCash = validBudget(budget) ?? START_CASH;
  return {
    version: 1,
    createdAt: now,
    startCash,
    cash: startCash,
    holdings: {},
    pending: [],
    fills: [],
    realizedTotal: 0,
    xp: 0,
    badges: {},
    lessonsDone: {},
    missions: { date: istDate(now), done: [] },
    streak: { last: "", count: 0 },
    tutorial: { step: 0, done: false, dismissed: false },
    benchmark: { niftyStart: null, startedAt: null },
    stats: { limitPlaced: 0, stopPlaced: 0, amoPlaced: 0, chartsViewed: 0, coachUsed: 0, tradeXpDate: "", tradeXpCount: 0, riskReviews: 0 },
    nextId: 1,
  };
}

/** True before the first order: changing the budget now loses nothing. */
export function isUntouched(s: GameState): boolean {
  return s.fills.length === 0 && s.pending.length === 0 && Object.keys(s.holdings).length === 0;
}

/** Change the budget of a game with no orders yet. Returns null if orders exist or the budget is invalid. */
export function withBudget(s: GameState, budget: number): GameState | null {
  const b = validBudget(budget);
  if (b == null || !isUntouched(s)) return null;
  return { ...s, startCash: b, cash: b };
}

/** Parse saved JSON; anything malformed starts a fresh game. Bad entries inside a good save are dropped. Never throws. */
export function loadState(raw: string | null, now: number): GameState {
  if (!raw) return initialState(now);
  try {
    const s = JSON.parse(raw) as Partial<GameState> | null;
    if (!isObj(s) || s!.version !== 1 || typeof s!.cash !== "number" || !Number.isFinite(s!.cash) || !isObj(s!.holdings)) {
      return initialState(now);
    }
    const base = initialState(now);
    const v = s as Partial<GameState>;

    const holdings: GameState["holdings"] = {};
    for (const [sym, h] of Object.entries(v.holdings as Record<string, unknown>)) {
      if (!Object.hasOwn(STOCK_BY_SYMBOL, sym) || !isObj(h)) continue;
      const x = h as Partial<Holding>;
      if (!isFiniteNum(x.qty) || x.qty <= 0 || !isFiniteNum(x.avg) || x.avg <= 0) continue;
      holdings[sym] = isFiniteNum(x.firstBought) ? (x as Holding) : { ...(x as Holding), firstBought: now };
    }

    const missions = isObj(v.missions) && typeof v.missions!.date === "string" && Array.isArray(v.missions!.done)
      ? { date: v.missions!.date, done: v.missions!.done.filter((d): d is string => typeof d === "string") }
      : base.missions;
    const streak = isObj(v.streak) && typeof v.streak!.last === "string" && isFiniteNum(v.streak!.count) && v.streak!.count >= 0
      ? v.streak! : base.streak;

    const t = isObj(v.tutorial) ? (v.tutorial as Partial<GameState["tutorial"]>) : {};
    const tutorial = {
      step: isFiniteNum(t.step) ? t.step : base.tutorial.step,
      done: typeof t.done === "boolean" ? t.done : base.tutorial.done,
      dismissed: typeof t.dismissed === "boolean" ? t.dismissed : base.tutorial.dismissed,
    };
    const b = isObj(v.benchmark) ? (v.benchmark as Partial<GameState["benchmark"]>) : {};
    const benchmark = {
      niftyStart: isFiniteNum(b.niftyStart) && b.niftyStart > 0 ? b.niftyStart : null,
      startedAt: isFiniteNum(b.startedAt) ? b.startedAt : null,
    };

    const stats = { ...base.stats } as Stats;
    const vs = isObj(v.stats) ? (v.stats as Record<string, unknown>) : {};
    for (const k of Object.keys(base.stats) as (keyof Stats)[]) {
      const val = vs[k];
      if (k === "tradeXpDate") { if (typeof val === "string") stats.tradeXpDate = val; }
      else if (isFiniteNum(val)) (stats as unknown as Record<string, number>)[k] = val;
    }

    const badges: GameState["badges"] = {};
    if (isObj(v.badges)) for (const [id, at] of Object.entries(v.badges as Record<string, unknown>)) if (isFiniteNum(at)) badges[id] = at;
    const lessonsDone: GameState["lessonsDone"] = {};
    if (isObj(v.lessonsDone)) {
      for (const [id, l] of Object.entries(v.lessonsDone as Record<string, unknown>)) {
        const x = l as Partial<GameState["lessonsDone"][string]>;
        if (isObj(l) && isFiniteNum(x.at) && isFiniteNum(x.score) && isFiniteNum(x.total)) lessonsDone[id] = x as GameState["lessonsDone"][string];
      }
    }

    return {
      ...base,
      createdAt: isFiniteNum(v.createdAt) ? v.createdAt : base.createdAt,
      startCash: validBudget(v.startCash) ?? START_CASH, // saves from before budgets existed began with ₹10 lakh
      cash: v.cash as number,
      holdings,
      pending: Array.isArray(v.pending) ? v.pending.filter(validPending) : [],
      fills: Array.isArray(v.fills) ? v.fills.filter(validFill) : [],
      badges,
      lessonsDone,
      realizedTotal: isFiniteNum(v.realizedTotal) ? v.realizedTotal : 0,
      xp: isFiniteNum(v.xp) ? v.xp : 0,
      nextId: isFiniteNum(v.nextId) ? v.nextId : base.nextId,
      stats,
      tutorial,
      benchmark,
      missions,
      streak,
    };
  } catch {
    return initialState(now);
  }
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
const isSide = (v: unknown): v is Side => v === "buy" || v === "sell";
const isKind = (v: unknown): v is OrderKind => v === "market" || v === "limit" || v === "stop";

function validPending(o: unknown): o is PendingOrder {
  if (!isObj(o)) return false;
  const x = o as Partial<PendingOrder>;
  return typeof x.id === "string" && typeof x.symbol === "string" && isSide(x.side) && isKind(x.kind)
    && isFiniteNum(x.qty) && x.qty > 0
    && (x.kind === "market" ? x.price === null || x.price === undefined : isFiniteNum(x.price) && x.price > 0)
    && isFiniteNum(x.placedAt) && typeof x.amo === "boolean"
    && (x.refPrice === undefined || (isFiniteNum(x.refPrice) && x.refPrice > 0));
}

function validFill(f: unknown): f is Fill {
  if (!isObj(f)) return false;
  const x = f as Partial<Fill>;
  return typeof x.id === "string" && typeof x.symbol === "string" && isSide(x.side) && isKind(x.kind)
    && isFiniteNum(x.qty) && x.qty > 0 && isFiniteNum(x.price) && isFiniteNum(x.charges) && isFiniteNum(x.at)
    && typeof x.practice === "boolean" && (x.realized === null || isFiniteNum(x.realized))
    && (x.waited === undefined || typeof x.waited === "boolean");
}

// ---------- money helpers ----------

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const chargesFor = (value: number) => round2(value * CHARGE_RATE);

/** Cash promised to waiting buy orders. */
export function reservedCash(s: GameState, quotes: Record<string, Quote> = {}): number {
  return round2(s.pending.filter((o) => o.side === "buy").reduce((sum, o) => {
    const px = o.price ?? quotes[o.symbol]?.price ?? o.refPrice ?? 0;
    const value = o.qty * px;
    return sum + value + chargesFor(value);
  }, 0));
}
export function availableCash(s: GameState, quotes: Record<string, Quote> = {}): number {
  return round2(s.cash - reservedCash(s, quotes));
}
export function pendingSellQty(s: GameState, symbol: string): number {
  return s.pending.filter((o) => o.side === "sell" && o.symbol === symbol).reduce((n, o) => n + o.qty, 0);
}

export interface PortfolioSummary {
  holdingsValue: number; invested: number; unrealized: number;
  total: number; returnPct: number; priced: boolean;
}
export function portfolioSummary(s: GameState, quotes: Record<string, Quote>): PortfolioSummary {
  let holdingsValue = 0, invested = 0, priced = true;
  for (const [sym, h] of Object.entries(s.holdings)) {
    const px = quotes[sym]?.price;
    if (px == null) priced = false;
    holdingsValue += h.qty * (px ?? h.avg);
    invested += h.qty * h.avg;
  }
  const total = round2(s.cash + holdingsValue);
  return {
    holdingsValue: round2(holdingsValue), invested: round2(invested),
    unrealized: round2(holdingsValue - invested), total,
    returnPct: round2(((total - s.startCash) / s.startCash) * 100), priced,
  };
}

export function sectorsHeld(s: GameState): Set<string> {
  return new Set(Object.keys(s.holdings).map((sym) => STOCK_BY_SYMBOL[sym]?.sector).filter(Boolean) as string[]);
}

// ---------- orders ----------

export interface OrderRequest { symbol: string; side: Side; kind: OrderKind; qty: number; price?: number | null }
export interface OrderContext { quote: Quote | undefined; quotes: Record<string, Quote>; marketOpen: boolean; practiceFill: boolean; now: number }
export interface OrderResult { ok: boolean; error?: string; state: GameState; fill?: Fill; pending?: PendingOrder; events: GameEvent[] }

function wouldFill(o: { side: Side; kind: OrderKind; price: number | null }, px: number): boolean {
  if (o.kind === "market") return true;
  if (o.price == null) return false;
  if (o.kind === "limit") return o.side === "buy" ? px <= o.price : px >= o.price;
  // stop-loss (sell only): triggers when price falls to or below the trigger
  return o.side === "sell" && px <= o.price;
}

function execute(s: GameState, symbol: string, side: Side, kind: OrderKind, qty: number, price: number, practice: boolean, now: number, waited = false):
  { state: GameState; fill?: Fill; error?: string } {
  const value = round2(qty * price);
  const charges = chargesFor(value);
  const holdings = { ...s.holdings };
  let cash = s.cash, realized: number | null = null, realizedTotal = s.realizedTotal;
  if (side === "buy") {
    if (value + charges > s.cash + 1e-6) return { state: s, error: "Not enough cash for this order." };
    const h = holdings[symbol];
    const newQty = (h?.qty ?? 0) + qty;
    // Average cost includes buy charges and is kept unrounded, so realized + unrealized = total P&L.
    // Round only for display.
    const avg = ((h ? h.qty * h.avg : 0) + value + charges) / newQty;
    holdings[symbol] = { qty: newQty, avg, firstBought: h?.firstBought ?? now };
    cash = round2(cash - value - charges);
  } else {
    const h = holdings[symbol];
    if (!h || h.qty < qty) return { state: s, error: "You don't own that many shares." };
    realized = round2((price - h.avg) * qty - charges);
    realizedTotal = round2(realizedTotal + realized);
    if (h.qty === qty) delete holdings[symbol];
    else holdings[symbol] = { ...h, qty: h.qty - qty };
    cash = round2(cash + value - charges);
  }
  const fill: Fill = { id: `F${s.nextId}`, symbol, side, kind, qty, price: round2(price), charges, at: now, practice, realized };
  if (waited) fill.waited = true;
  return {
    state: { ...s, cash, holdings, realizedTotal, fills: [fill, ...s.fills].slice(0, 500), nextId: s.nextId + 1 },
    fill,
  };
}

export function placeOrder(s: GameState, req: OrderRequest, ctx: OrderContext): OrderResult {
  const fail = (error: string): OrderResult => ({ ok: false, error, state: s, events: [] });
  const info = STOCK_BY_SYMBOL[req.symbol];
  if (!info) return fail("Unknown stock.");
  const qty = Number(req.qty);
  if (!Number.isInteger(qty) || qty <= 0) return fail("Enter a whole number of shares, 1 or more.");
  if (qty > MAX_QTY) return fail(`You can trade at most ${MAX_QTY.toLocaleString("en-IN")} shares at once.`);
  if (req.kind === "stop" && req.side !== "sell") return fail("A stop-loss order is for selling shares you own.");
  const price = req.kind === "market" ? null : Number(req.price);
  if (req.kind !== "market" && (!Number.isFinite(price) || (price as number) <= 0)) {
    return fail(req.kind === "limit" ? "Enter a limit price above ₹0." : "Enter a trigger price above ₹0.");
  }
  const px = ctx.quote?.price;
  if (req.kind === "market" && px == null) return fail("No price for this stock right now. Try again in a moment.");
  if (req.kind === "stop" && px != null && (price as number) >= px) return fail(`Set the trigger below the current price (${rupees(px)}).`);

  if (req.side === "sell") {
    const owned = s.holdings[req.symbol]?.qty ?? 0;
    const free = owned - pendingSellQty(s, req.symbol);
    if (qty > free) return fail(owned === 0 ? "You don't own this stock yet." : `You can sell up to ${free} shares (others are in waiting orders).`);
  } else {
    const est = qty * (price ?? px ?? 0);
    if (est + chargesFor(est) > availableCash(s, ctx.quotes) + 1e-6) return fail("Not enough cash for this order.");
  }

  const canFillNow = px != null && (ctx.marketOpen || ctx.practiceFill) && wouldFill({ side: req.side, kind: req.kind, price }, px);
  if (canFillNow) {
    const newSector = req.side === "buy" && !sectorsHeld(s).has(info.sector);
    const r = execute(s, req.symbol, req.side, req.kind, qty, px as number, !ctx.marketOpen, ctx.now);
    if (r.error || !r.fill) return fail(r.error ?? "Order failed.");
    return {
      ok: true, state: r.state, fill: r.fill,
      events: [{ type: "order_placed", order: null, kind: req.kind, amo: false }, { type: "trade", fill: r.fill, newSector }],
    };
  }
  const pending: PendingOrder = {
    id: `O${s.nextId}`, symbol: req.symbol, side: req.side, kind: req.kind, qty, price,
    placedAt: ctx.now, amo: !ctx.marketOpen,
  };
  if (px != null && Number.isFinite(px) && px > 0) pending.refPrice = px;
  return {
    ok: true, pending,
    state: { ...s, pending: [...s.pending, pending], nextId: s.nextId + 1 },
    events: [{ type: "order_placed", order: pending, kind: req.kind, amo: pending.amo }],
  };
}

export function cancelOrder(s: GameState, id: string): GameState {
  return { ...s, pending: s.pending.filter((o) => o.id !== id) };
}

/** Fill waiting orders whose conditions are met. Only runs while the market is open. */
export function processPending(s: GameState, quotes: Record<string, Quote>, marketOpen: boolean, now: number):
  { state: GameState; events: GameEvent[]; notes: Note[] } {
  if (!marketOpen || s.pending.length === 0) return { state: s, events: [], notes: [] };
  let state = s;
  const events: GameEvent[] = [];
  const notes: Note[] = [];
  for (const o of s.pending) {
    const q = quotes[o.symbol];
    if (!q || q.stale === true) continue;    // never fill on a price the server could not refresh
    const px = q.price;
    if (px == null || !Number.isFinite(px) || !wouldFill(o, px)) continue;
    const without = { ...state, pending: state.pending.filter((p) => p.id !== o.id) };
    const newSector = o.side === "buy" && !sectorsHeld(without).has(STOCK_BY_SYMBOL[o.symbol]?.sector ?? "");
    const r = execute(without, o.symbol, o.side, o.kind, o.qty, px, false, now, true);
    if (r.error || !r.fill) {
      state = without;
      notes.push({ kind: "error", text: `Cancelled your ${o.side} order for ${o.symbol}: ${r.error}` });
      continue;
    }
    state = r.state;
    events.push({ type: "trade", fill: r.fill, newSector });
    const label = o.kind === "stop" ? "Stop-loss" : o.kind === "limit" ? "Limit order" : "Order";
    notes.push({ kind: "info", text: `${label} filled: ${o.side === "buy" ? "bought" : "sold"} ${o.qty} ${o.symbol} at ₹${px.toLocaleString("en-IN")}` });
  }
  return { state, events, notes };
}

// ---------- levels ----------

export const LEVELS = [
  { xp: 0, title: "Rookie" },
  { xp: 100, title: "Learner" },
  { xp: 250, title: "Apprentice Trader" },
  { xp: 450, title: "Chart Reader" },
  { xp: 700, title: "Smart Investor" },
  { xp: 1000, title: "Risk Manager" },
  { xp: 1500, title: "Portfolio Builder" },
  { xp: 2200, title: "Market Analyst" },
  { xp: 3200, title: "Pro Trader" },
  { xp: 4500, title: "Market Master" },
];
export function levelFor(xp: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].xp) i++;
  const cur = LEVELS[i], next = LEVELS[i + 1] ?? null;
  const progress = next ? (xp - cur.xp) / (next.xp - cur.xp) : 1;
  return { level: i + 1, title: cur.title, next, progress: Math.max(0, Math.min(1, progress)) };
}

// ---------- missions ----------

export interface Mission { id: string; text: string; xp: number }
export const MISSION_POOL: Mission[] = [
  { id: "buy", text: "Buy any stock", xp: 25 },
  { id: "sell", text: "Sell some shares you own", xp: 25 },
  { id: "limit", text: "Place a limit order", xp: 30 },
  { id: "stop", text: "Protect a holding with a stop-loss order", xp: 30 },
  { id: "lesson", text: "Finish a lesson", xp: 30 },
  { id: "chart", text: "Open a stock's price chart", xp: 20 },
  { id: "coach", text: "Ask the coach a question", xp: 20 },
  { id: "newsector", text: "Buy a stock from a sector you don't own yet", xp: 35 },
  { id: "quiz", text: "Get every answer right in a lesson quiz", xp: 35 },
];

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Three missions for an IST date, the same for everyone that day. */
export function missionsFor(date: string): Mission[] {
  const pool = [...MISSION_POOL];
  const out: Mission[] = [];
  let h = hash(date);
  while (out.length < 3) {
    const i = h % pool.length;
    out.push(pool.splice(i, 1)[0]);
    h = hash(String(h));
  }
  return out;
}

function missionHit(id: string, ev: GameEvent): boolean {
  switch (id) {
    case "buy": return ev.type === "trade" && ev.fill.side === "buy";
    case "sell": return ev.type === "trade" && ev.fill.side === "sell";
    case "limit": return ev.type === "order_placed" && ev.kind === "limit";
    case "stop": return ev.type === "order_placed" && ev.kind === "stop";
    case "lesson": return ev.type === "lesson_done" && ev.score > 0;
    case "chart": return ev.type === "chart_viewed";
    case "coach": return ev.type === "coach_used";
    case "newsector": return ev.type === "trade" && ev.fill.side === "buy" && ev.newSector;
    case "quiz": return ev.type === "lesson_done" && ev.total > 0 && ev.score === ev.total;
    default: return false;
  }
}

// ---------- tutorial: guided first trade ----------

export const TUTORIAL_STEPS = [
  { title: "Your first trade", body: "You have practice money to spend. Let's buy your first stock together. Nothing here is real money." },
  { title: "Pick a company", body: "Open the Market tab and tap a company whose products or services you know. Any stock works for practice." },
  { title: "Place the order", body: "Look at the chart, then enter a small quantity like 5 shares and press Buy." },
  { title: "Check your portfolio", body: "Open the Portfolio tab to see your shares, what you paid and your profit or loss." },
];
export const TUTORIAL_XP = 50;
export const RISK_REVIEW_XP = 20;            // first time the player opens the risk report

// ---------- badges ----------

export interface BadgeDef { id: string; name: string; icon: string; desc: string; xp: number }
export const BADGES: BadgeDef[] = [
  { id: "first_steps", name: "First Steps", icon: "👣", desc: "Finish the guided first trade", xp: 50 },
  { id: "first_trade", name: "First Trade", icon: "🎯", desc: "Make your first trade", xp: 30 },
  { id: "diversified", name: "Diversified", icon: "🧺", desc: "Own stocks from 3 different sectors", xp: 60 },
  { id: "five_stocks", name: "Collector", icon: "🗂️", desc: "Own 5 different stocks at once", xp: 60 },
  { id: "profit_taker", name: "Profit Taker", icon: "💰", desc: "Sell shares for a profit", xp: 50 },
  { id: "limit_pro", name: "Patient Buyer", icon: "⏳", desc: "Get a waiting limit order filled", xp: 50 },
  { id: "safety_first", name: "Safety First", icon: "🛡️", desc: "Place a stop-loss order", xp: 40 },
  { id: "planner", name: "Night Planner", icon: "🌙", desc: "Queue an order for the next market open (untick Practice fill)", xp: 30 },
  { id: "scholar", name: "Scholar", icon: "📚", desc: "Finish 3 lessons", xp: 60 },
  { id: "graduate", name: "Graduate", icon: "🎓", desc: "Finish every lesson", xp: 150 },
  { id: "quiz_ace", name: "Quiz Ace", icon: "🧠", desc: "Get a perfect score in 3 quizzes", xp: 80 },
  { id: "streak3", name: "On a Roll", icon: "🔥", desc: "Play 3 days in a row", xp: 60 },
  { id: "streak7", name: "Habit Builder", icon: "📅", desc: "Play 7 days in a row", xp: 150 },
  { id: "hodl", name: "Steady Hands", icon: "🪨", desc: "Hold a stock for 7 days", xp: 80 },
  { id: "beat_nifty", name: "Beat the Nifty", icon: "🏆", desc: "Beat the Nifty 50's return after 7+ days, with at least half your money in stocks", xp: 120 },
  { id: "ten_percent", name: "Up 10%", icon: "🚀", desc: "Grow your portfolio 10% above your starting budget", xp: 60 },
  { id: "risk_aware", name: "Risk Aware", icon: "📉", desc: "Open your portfolio's risk report", xp: 40 },
  { id: "steady_hand", name: "Balanced Builder", icon: "⚖️", desc: "Finish the risk lesson and hold 3+ stocks with none above 40% of your holdings", xp: 80 },
];
const BADGE_BY_ID = Object.fromEntries(BADGES.map((b) => [b.id, b]));

/** Largest single holding as a share of all holdings, valued at the live price when known, else at average cost. */
export function maxHoldingWeight(s: GameState, quotes: Record<string, Quote> = {}): number {
  const values = Object.entries(s.holdings).map(([sym, h]) => h.qty * (quotes[sym]?.price ?? h.avg));
  const total = values.reduce((a, b) => a + b, 0);
  return total > 0 ? Math.max(...values) / total : 0;
}

function earnedNow(s: GameState, now: number, market?: { quotes: Record<string, Quote>; index: Quote | null }): string[] {
  const ids: string[] = [];
  const perfect = Object.values(s.lessonsDone).filter((l) => l.total > 0 && l.score === l.total).length;
  if (s.tutorial.done) ids.push("first_steps");
  if (s.fills.length > 0) ids.push("first_trade");
  if (sectorsHeld(s).size >= 3) ids.push("diversified");
  if (Object.keys(s.holdings).length >= 5) ids.push("five_stocks");
  if (s.fills.some((f) => f.side === "sell" && (f.realized ?? 0) > 0)) ids.push("profit_taker");
  if (s.fills.some((f) => f.kind === "limit" && f.waited === true)) ids.push("limit_pro");
  if (s.stats.stopPlaced > 0) ids.push("safety_first");
  if (s.stats.amoPlaced > 0) ids.push("planner");
  if (Object.keys(s.lessonsDone).length >= 3) ids.push("scholar");
  if (LESSON_IDS.every((id) => s.lessonsDone[id])) ids.push("graduate");
  if (perfect >= 3) ids.push("quiz_ace");
  if (s.streak.count >= 3) ids.push("streak3");
  if (s.streak.count >= 7) ids.push("streak7");
  if (Object.values(s.holdings).some((h) => now - h.firstBought >= 7 * 86_400_000)) ids.push("hodl");
  if ((s.stats.riskReviews ?? 0) > 0) ids.push("risk_aware");
  if (s.lessonsDone["measuring-risk"] && Object.keys(s.holdings).length >= 3 && maxHoldingWeight(s, market?.quotes) <= 0.4 + 1e-9) {
    ids.push("steady_hand");
  }
  if (market) {
    const sum = portfolioSummary(s, market.quotes);
    if (sum.priced && s.fills.length > 0) {
      if (sum.total >= s.startCash * 1.1) ids.push("ten_percent");
      const n0 = s.benchmark.niftyStart, n1 = market.index?.price;
      // Only counts with at least half the portfolio in stocks (sitting in cash isn't beating the index)
      // and after the game has run 7+ days, so one lucky day doesn't count.
      const invested = sum.total > 0 && sum.holdingsValue >= 0.5 * sum.total;
      const age = now - Math.max(s.createdAt, s.benchmark.startedAt ?? s.createdAt);
      if (n0 && n1 && invested && s.benchmark.startedAt && age >= 7 * 86_400_000) {
        const nifty = ((n1 - n0) / n0) * 100;
        if (sum.returnPct > nifty + 0.1) ids.push("beat_nifty");
      }
    }
  }
  return ids.filter((id) => !s.badges[id]);
}

function awardBadges(s: GameState, now: number, notes: Note[], market?: { quotes: Record<string, Quote>; index: Quote | null }): GameState {
  const fresh = earnedNow(s, now, market);
  if (!fresh.length) return s;
  const badges = { ...s.badges };
  let xp = s.xp;
  for (const id of fresh) {
    badges[id] = now;
    xp += BADGE_BY_ID[id].xp;
    notes.push({ kind: "badge", text: `Badge unlocked: ${BADGE_BY_ID[id].icon} ${BADGE_BY_ID[id].name} (+${BADGE_BY_ID[id].xp} XP)` });
  }
  return { ...s, badges, xp };
}

// ---------- events ----------

function addXp(s: GameState, amount: number, why: string, notes: Note[]): GameState {
  if (amount <= 0) return s;
  notes.push({ kind: "xp", text: `+${amount} XP · ${why}` });
  return { ...s, xp: s.xp + amount };
}

function dayBefore(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function applyEvent(s0: GameState, ev: GameEvent, now: number): { state: GameState; notes: Note[] } {
  const notes: Note[] = [];
  const today = istDate(now);
  const levelBefore = levelFor(s0.xp).level;
  let s: GameState = s0.missions.date === today ? s0 : { ...s0, missions: { date: today, done: [] } };

  switch (ev.type) {
    case "visit": {
      if (s.streak.last !== today) {
        const count = s.streak.last === dayBefore(today) ? s.streak.count + 1 : 1;
        s = { ...s, streak: { last: today, count } };
        s = addXp(s, XP.visit, count > 1 ? `${count}-day streak` : "Daily visit", notes);
      }
      break;
    }
    case "tutorial_start": {
      let step = s.tutorial.step;
      if (!s.tutorial.done) {
        if (s.fills.length > 0) step = Math.max(step, 3);   // already traded: go straight to "Check your portfolio"
        else if (step === 0) step = 1;
      }
      if (step !== s.tutorial.step || s.tutorial.dismissed) s = { ...s, tutorial: { ...s.tutorial, step, dismissed: false } };
      break;
    }
    case "tutorial_dismiss":
      if (!s.tutorial.dismissed) s = { ...s, tutorial: { ...s.tutorial, dismissed: true } };
      break;
    case "stock_selected":
      if (!s.tutorial.done && s.tutorial.step === 1) s = { ...s, tutorial: { ...s.tutorial, step: 2 } };
      break;
    case "chart_viewed":
      s = { ...s, stats: { ...s.stats, chartsViewed: s.stats.chartsViewed + 1 } };
      break;
    case "coach_used":
      s = { ...s, stats: { ...s.stats, coachUsed: s.stats.coachUsed + 1 } };
      break;
    case "portfolio_opened":
      if (!s.tutorial.done && s.tutorial.step === 3 && s.fills.length > 0) {
        s = { ...s, tutorial: { ...s.tutorial, step: 4, done: true } };
        s = addXp(s, TUTORIAL_XP, "Guided first trade complete", notes);
      }
      break;
    case "lesson_done": {
      const prev = s.lessonsDone[ev.id];
      const firstTime = !prev;
      const nowPerfect = ev.total > 0 && ev.score === ev.total;
      const wasPerfect = prev ? prev.score === prev.total : false;
      const best = prev && prev.score > ev.score ? prev : { at: now, score: ev.score, total: ev.total };
      s = { ...s, lessonsDone: { ...s.lessonsDone, [ev.id]: best } };
      if (firstTime) s = addXp(s, XP.lesson, "Lesson complete", notes);
      if (nowPerfect && !wasPerfect) s = addXp(s, XP.perfectQuiz, "Perfect quiz", notes);
      break;
    }
    case "order_placed": {
      const st = { ...s.stats };
      if (ev.kind === "limit") st.limitPlaced++;
      if (ev.kind === "stop") st.stopPlaced++;
      if (ev.amo) st.amoPlaced++;
      s = { ...s, stats: st };
      break;
    }
    case "trade": {
      const st = { ...s.stats };
      if (st.tradeXpDate !== today) { st.tradeXpDate = today; st.tradeXpCount = 0; }
      // Selling shares bought the same IST day earns no trade XP (no XP for quick in-and-out flips).
      const sameDayFlip = ev.fill.side === "sell" && s.fills.some((f) =>
        f.side === "buy" && f.symbol === ev.fill.symbol && f.id !== ev.fill.id && istDate(f.at) === today);
      const earns = !sameDayFlip && st.tradeXpCount < DAILY_TRADE_XP_CAP;
      if (earns) st.tradeXpCount++;
      s = { ...s, stats: st };
      if (earns) s = addXp(s, XP.trade, ev.fill.side === "buy" ? `Bought ${ev.fill.symbol}` : `Sold ${ev.fill.symbol}`, notes);
      if (!s.tutorial.done && s.tutorial.step <= 2) s = { ...s, tutorial: { ...s.tutorial, step: 3 } };
      break;
    }
    case "risk_reviewed": {
      const before = s.stats.riskReviews ?? 0;
      s = { ...s, stats: { ...s.stats, riskReviews: before + 1 } };
      if (before === 0) s = addXp(s, RISK_REVIEW_XP, "Checked your risk", notes);
      break;
    }
  }

  // Daily missions
  for (const m of missionsFor(today)) {
    if (!s.missions.done.includes(m.id) && missionHit(m.id, ev)) {
      s = { ...s, missions: { date: today, done: [...s.missions.done, m.id] } };
      notes.push({ kind: "mission", text: `Mission complete: ${m.text}` });
      s = addXp(s, m.xp, "Daily mission", notes);
    }
  }

  s = awardBadges(s, now, notes);
  const after = levelFor(s.xp);
  if (after.level > levelBefore) notes.push({ kind: "level", text: `Level up! You're now level ${after.level}: ${after.title}` });
  return { state: s, notes };
}

/** Run after new prices arrive: set the Nifty starting point and check price-based badges. */
export function applyMarket(s0: GameState, quotes: Record<string, Quote>, index: Quote | null, now: number): { state: GameState; notes: Note[] } {
  const notes: Note[] = [];
  let s = s0;
  if (s.benchmark.niftyStart == null && index?.price) {
    s = { ...s, benchmark: { niftyStart: index.price, startedAt: now } };
  }
  const levelBefore = levelFor(s.xp).level;
  s = awardBadges(s, now, notes, { quotes, index });
  const after = levelFor(s.xp);
  if (after.level > levelBefore) notes.push({ kind: "level", text: `Level up! You're now level ${after.level}: ${after.title}` });
  return { state: s, notes };
}
