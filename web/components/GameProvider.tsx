"use client";
// Holds the game state (saved in localStorage), live quotes, and toasts.
// Every tab reads and changes the game only through useGame().
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  applyEvent, applyMarket, cancelOrder, initialState, loadState, placeOrder, processPending, withBudget,
  type GameEvent, type GameState, type Note, type OrderRequest, type OrderResult,
} from "@/lib/game";
import type { MarketStatus, Quote, QuotesResponse } from "@/lib/types";
import type { LessonId } from "@/lib/lessonMeta";

const STORAGE_KEY = "intelstock-game-v1";
const BACKUP_KEY = "intelstock-game-v1-backup";
export type Tab = "home" | "market" | "portfolio" | "learn" | "coach" | "badges";

export interface Toast extends Note {
  id: number;
  createdAt: number;                   // when it was shown, ms
  expiresAt: number;                   // when it should go away (Toasts may extend this while paused)
}

/** How long a toast of this kind stays up, ms. */
export function toastDuration(kind: Note["kind"]): number {
  return kind === "badge" || kind === "level" || kind === "error" ? 6000 : 3500;
}

interface GameCtx {
  ready: boolean;                      // state loaded from the browser
  state: GameState;
  quotes: Record<string, Quote>;
  index: Quote | null;
  market: MarketStatus | null;
  pricesAt: number | null;             // when prices were last fetched
  priceError: string | null;
  loadingPrices: boolean;
  pricesStale: boolean;                // last good prices older than 90 s, or a fetch failed since
  refreshPrices: () => Promise<void>;
  tab: Tab;
  setTab: (t: Tab) => void;
  selected: string | null;             // symbol open in the stock panel
  selectStock: (symbol: string | null) => void;
  dispatch: (ev: GameEvent) => void;
  order: (req: OrderRequest, practiceFill: boolean) => OrderResult;
  cancel: (id: string) => void;
  reset: (budget?: number) => void;
  /** Use a new starting budget: kept progress if no orders yet, otherwise a fresh game. */
  startWithBudget: (budget: number) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  pushToast: (n: Note) => void;
  lastFill: { symbol: string; at: number; id: string } | null;   // for coach tips after a trade
  tutorialHidden: boolean;             // player hid the guided first trade (saved)
  showTutorial: () => void;
  hideTutorial: () => void;
  lessonToOpen: LessonId | null;       // lesson the Learn tab should open next
  openLesson: (id: LessonId) => void;
  clearLessonToOpen: () => void;
}

const Ctx = createContext<GameCtx | null>(null);

export function useGame(): GameCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useGame must be used inside <GameProvider>");
  return c;
}

const OPEN_POLL_MS = 20_000;
const CLOSED_POLL_MS = 120_000;
const STALE_MS = 90_000;               // prices older than this are "may be out of date"
const UNKNOWN_STATUS_MS = 120_000;     // after a failed fetch, older than this shows "Status unknown"
const FETCH_TIMEOUT_MS = 15_000;
const STALE_CHECK_MS = 5_000;

const UNKNOWN_MARKET: MarketStatus = { open: false, label: "Status unknown", detail: "Couldn't reach prices. Retrying…" };

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>(() => initialState(0));
  const [ready, setReady] = useState(false);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [index, setIndex] = useState<Quote | null>(null);
  const [market, setMarket] = useState<MarketStatus | null>(null);
  const [pricesAt, setPricesAt] = useState<number | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [pricesStale, setPricesStale] = useState(false);
  const [tab, setTabRaw] = useState<Tab>("home");
  const [selected, setSelected] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lastFill, setLastFill] = useState<{ symbol: string; at: number; id: string } | null>(null);
  const [lessonToOpen, setLessonToOpen] = useState<LessonId | null>(null);
  const toastId = useRef(1);
  // Only commit() and the cross-tab reload write this, so it always holds the newest state.
  const stateRef = useRef(state);

  const pushNotes = useCallback((notes: Note[]) => {
    if (!notes.length) return;
    const now = Date.now();
    setToasts((t) => [
      ...t,
      ...notes.map((n) => ({ ...n, id: toastId.current++, createdAt: now, expiresAt: now + toastDuration(n.kind) })),
    ].slice(-6));
  }, []);
  const pushToast = useCallback((n: Note) => pushNotes([n]), [pushNotes]);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // Commit a new state and save it.
  const commit = useCallback((next: GameState) => {
    stateRef.current = next;
    setState(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
  }, []);

  const runEvents = useCallback((base: GameState, events: GameEvent[]): GameState => {
    let s = base;
    const notes: Note[] = [];
    for (const ev of events) {
      const r = applyEvent(s, ev, Date.now());
      s = r.state;
      notes.push(...r.notes);
      if (ev.type === "trade") setLastFill({ symbol: ev.fill.symbol, at: ev.fill.at, id: ev.fill.id });
    }
    pushNotes(notes);
    return s;
  }, [pushNotes]);

  // Commit only when the event actually changed something (no needless saves or re-renders).
  const dispatch = useCallback((ev: GameEvent) => {
    const before = stateRef.current;
    const next = runEvents(before, [ev]);
    if (next !== before) commit(next);
  }, [commit, runEvents]);

  // Load the saved game once, then count today's visit.
  useEffect(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch { /* blocked */ }
    const now = Date.now();
    let loaded: GameState | null = null;
    let notes: Note[] = [];
    try {
      // loadState quietly starts a brand-new game when the save is unreadable. Probe with an
      // impossible "now" so a fallback can be told apart from a real save.
      const probe = loadState(raw, -1);
      const fellBack = raw != null && probe.createdAt === -1 && probe.xp === 0 && probe.fills.length === 0;
      if (!fellBack) {
        const r = applyEvent(loadState(raw, now), { type: "visit" }, now);
        loaded = r.state;
        notes = r.notes;
      }
    } catch { /* handled below */ }
    if (!loaded) {
      if (raw != null) {
        try { localStorage.setItem(BACKUP_KEY, raw); } catch { /* blocked */ }
      }
      const r = applyEvent(initialState(now), { type: "visit" }, now);
      loaded = r.state;
      notes = [
        ...(raw != null ? [{ kind: "error" as const, text: "We couldn't read your saved game, so we started a new one. A copy of the old save was kept." }] : []),
        ...r.notes,
      ];
    }
    commit(loaded);
    pushNotes(notes);
    setReady(true);
  }, [commit, pushNotes]);

  // Another tab saved the game: show its state here (don't write it back).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;   // null = storage cleared
      try {
        const next = loadState(e.newValue, Date.now());   // removed or cleared = fresh game
        stateRef.current = next;
        setState(next);
      } catch { /* keep what we have */ }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;
  const indexRef = useRef(index);
  indexRef.current = index;
  const marketRef = useRef<MarketStatus | null>(null);

  // Price freshness bookkeeping.
  const lastGoodAt = useRef<number | null>(null);    // client time of the last good prices
  const failedSinceGood = useRef(false);
  const seqRef = useRef(0);                           // id of the newest fetch started
  const appliedSeq = useRef(0);                       // newest fetch whose result was used
  const inFlight = useRef(0);

  const computeStale = useCallback(() => {
    const at = lastGoodAt.current;
    return failedSinceGood.current || (at != null && Date.now() - at > STALE_MS);
  }, []);

  const refreshPrices = useCallback(async () => {
    const seq = ++seqRef.current;
    inFlight.current++;
    setLoadingPrices(true);
    try {
      const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined;
      const res = await fetch("/api/quotes", { cache: "no-store", signal });
      const data = (await res.json()) as QuotesResponse | { error: string };
      if (!("quotes" in data)) throw new Error("bad response");
      if (Object.keys(data.quotes).length === 0) throw new Error("no prices");
      if (seq < appliedSeq.current) return;           // a newer fetch already landed
      appliedSeq.current = seq;
      const allStale = Object.values(data.quotes).every((q) => q.stale === true);
      setQuotes(data.quotes);
      setIndex(data.index);
      setMarket(data.market);
      marketRef.current = data.market;
      setPricesAt(data.fetchedAt);
      if (allStale) {
        failedSinceGood.current = true;
        setPriceError("Prices may be out of date right now. Retrying soon.");
      } else {
        lastGoodAt.current = Date.now();
        failedSinceGood.current = false;
        setPriceError(data.missing.length ? `${data.missing.length} stocks have no fresh price right now.` : null);
      }
      setPricesStale(computeStale());
      // Count today's visit, fill waiting orders, then check price-based badges.
      let s = runEvents(stateRef.current, [{ type: "visit" }]);
      const p = processPending(s, data.quotes, data.market.open, Date.now());
      s = runEvents(p.state, p.events);
      pushNotes(p.notes);
      const m = applyMarket(s, data.quotes, data.index, Date.now());
      pushNotes(m.notes);
      if (m.state !== stateRef.current) commit(m.state);
    } catch {
      if (seq < appliedSeq.current) return;           // a newer fetch already succeeded
      failedSinceGood.current = true;
      setPricesStale(true);
      setPriceError("Live prices are unavailable right now. Retrying soon.");
      const at = lastGoodAt.current;
      if (at == null || Date.now() - at > UNKNOWN_STATUS_MS) {
        setMarket(UNKNOWN_MARKET);
        marketRef.current = UNKNOWN_MARKET;
      }
    } finally {
      inFlight.current--;
      if (inFlight.current === 0) setLoadingPrices(false);
    }
  }, [commit, computeStale, pushNotes, runEvents]);

  // Re-check freshness as time passes (prices age even without a new fetch).
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => setPricesStale(computeStale()), STALE_CHECK_MS);
    return () => clearInterval(id);
  }, [ready, computeStale]);

  // Poll faster while the market is open (or while retrying); pause while the tab is hidden.
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const loop = async () => {
      if (document.visibilityState === "visible") await refreshPrices();
      if (stopped) return;
      const fast = marketRef.current?.open || failedSinceGood.current;
      timer = setTimeout(loop, fast ? OPEN_POLL_MS : CLOSED_POLL_MS);
    };
    loop();
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      dispatch({ type: "visit" });                    // safe to repeat: only counts once a day
      setPricesStale(computeStale());
      if (inFlight.current === 0) refreshPrices();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, [ready, refreshPrices, dispatch, computeStale]);

  const order = useCallback((req: OrderRequest, practiceFill: boolean): OrderResult => {
    const q = quotesRef.current[req.symbol];
    if (computeStale() || q?.stale === true) {
      const error = "Prices may be out of date, so this order can't go through yet. We're refreshing them now. Try again in a few seconds.";
      pushNotes([{ kind: "error", text: error }]);
      setPricesStale(true);
      if (inFlight.current === 0) void refreshPrices();
      return { ok: false, error, state: stateRef.current, events: [] };
    }
    const r = placeOrder(stateRef.current, req, {
      quote: q, quotes: quotesRef.current,
      marketOpen: !!marketRef.current?.open, practiceFill, now: Date.now(),
    });
    if (r.ok) commit(runEvents(r.state, r.events));
    return r;
  }, [commit, computeStale, pushNotes, refreshPrices, runEvents]);

  const cancel = useCallback((id: string) => commit(cancelOrder(stateRef.current, id)), [commit]);

  const reset = useCallback((budget?: number) => {
    const fresh = initialState(Date.now(), budget ?? stateRef.current.startCash);
    const r = applyEvent(fresh, { type: "visit" }, Date.now());
    const m = applyMarket(r.state, quotesRef.current, indexRef.current, Date.now());
    commit(m.state);
    setToasts([]);
    setSelected(null);
    setLastFill(null);
    setLessonToOpen(null);
    setTabRaw("home");
  }, [commit]);

  const startWithBudget = useCallback((budget: number) => {
    const kept = withBudget(stateRef.current, budget);
    if (kept) commit(kept);
    else reset(budget);
  }, [commit, reset]);

  const setTab = useCallback((t: Tab) => {
    setTabRaw(t);
    if (t === "portfolio") dispatch({ type: "portfolio_opened" });
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [dispatch]);

  const selectStock = useCallback((symbol: string | null) => {
    setSelected(symbol);
    if (symbol) dispatch({ type: "stock_selected", symbol });
  }, [dispatch]);

  // tutorial_start also clears the saved "dismissed" flag.
  const showTutorial = useCallback(() => dispatch({ type: "tutorial_start" }), [dispatch]);
  const hideTutorial = useCallback(() => dispatch({ type: "tutorial_dismiss" }), [dispatch]);
  const tutorialHidden = state.tutorial.dismissed;

  const openLesson = useCallback((id: LessonId) => {
    setLessonToOpen(id);
    setTab("learn");
  }, [setTab]);
  const clearLessonToOpen = useCallback(() => setLessonToOpen(null), []);

  const value = useMemo<GameCtx>(() => ({
    ready, state, quotes, index, market, pricesAt, priceError, loadingPrices, pricesStale, refreshPrices,
    tab, setTab, selected, selectStock, dispatch, order, cancel, reset, startWithBudget,
    toasts, dismissToast, pushToast, lastFill,
    tutorialHidden, showTutorial, hideTutorial, lessonToOpen, openLesson, clearLessonToOpen,
  }), [ready, state, quotes, index, market, pricesAt, priceError, loadingPrices, pricesStale, refreshPrices,
    tab, setTab, selected, selectStock, dispatch, order, cancel, reset, startWithBudget, toasts, dismissToast, pushToast, lastFill,
    tutorialHidden, showTutorial, hideTutorial, lessonToOpen, openLesson, clearLessonToOpen]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
