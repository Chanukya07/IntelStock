"use client";
// Holds the game state (saved in localStorage), live quotes, and toasts.
// Every tab reads and changes the game only through useGame().
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  applyEvent, applyMarket, cancelOrder, initialState, loadState, placeOrder, processPending,
  type GameEvent, type GameState, type Note, type OrderRequest, type OrderResult,
} from "@/lib/game";
import type { MarketStatus, Quote, QuotesResponse } from "@/lib/types";

const STORAGE_KEY = "intelstock-game-v1";
export type Tab = "home" | "market" | "portfolio" | "learn" | "coach" | "badges";

export interface Toast extends Note { id: number }

interface GameCtx {
  ready: boolean;                      // state loaded from the browser
  state: GameState;
  quotes: Record<string, Quote>;
  index: Quote | null;
  market: MarketStatus | null;
  pricesAt: number | null;             // when prices were last fetched
  priceError: string | null;
  loadingPrices: boolean;
  refreshPrices: () => Promise<void>;
  tab: Tab;
  setTab: (t: Tab) => void;
  selected: string | null;             // symbol open in the stock panel
  selectStock: (symbol: string | null) => void;
  dispatch: (ev: GameEvent) => void;
  order: (req: OrderRequest, practiceFill: boolean) => OrderResult;
  cancel: (id: string) => void;
  reset: () => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  pushToast: (n: Note) => void;
  lastFill: { symbol: string; at: number } | null;   // for coach tips after a trade
}

const Ctx = createContext<GameCtx | null>(null);

export function useGame(): GameCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useGame must be used inside <GameProvider>");
  return c;
}

const OPEN_POLL_MS = 20_000;
const CLOSED_POLL_MS = 120_000;

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>(() => initialState(0));
  const [ready, setReady] = useState(false);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [index, setIndex] = useState<Quote | null>(null);
  const [market, setMarket] = useState<MarketStatus | null>(null);
  const [pricesAt, setPricesAt] = useState<number | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [tab, setTabRaw] = useState<Tab>("home");
  const [selected, setSelected] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lastFill, setLastFill] = useState<{ symbol: string; at: number } | null>(null);
  const toastId = useRef(1);
  const stateRef = useRef(state);
  stateRef.current = state;

  const pushNotes = useCallback((notes: Note[]) => {
    if (!notes.length) return;
    setToasts((t) => [...t, ...notes.map((n) => ({ ...n, id: toastId.current++ }))].slice(-6));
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
      if (ev.type === "trade") setLastFill({ symbol: ev.fill.symbol, at: ev.fill.at });
    }
    pushNotes(notes);
    return s;
  }, [pushNotes]);

  const dispatch = useCallback((ev: GameEvent) => {
    commit(runEvents(stateRef.current, [ev]));
  }, [commit, runEvents]);

  // Load the saved game once, then count today's visit.
  useEffect(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch { /* blocked */ }
    const loaded = loadState(raw, Date.now());
    const r = applyEvent(loaded, { type: "visit" }, Date.now());
    commit(r.state);
    pushNotes(r.notes);
    setReady(true);
  }, [commit, pushNotes]);

  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;
  const marketRef = useRef<MarketStatus | null>(null);

  const refreshPrices = useCallback(async () => {
    setLoadingPrices(true);
    try {
      const res = await fetch("/api/quotes", { cache: "no-store" });
      const data = (await res.json()) as QuotesResponse | { error: string };
      if (!("quotes" in data)) throw new Error("bad response");
      if (Object.keys(data.quotes).length === 0) throw new Error("no prices");
      setQuotes(data.quotes);
      setIndex(data.index);
      setMarket(data.market);
      marketRef.current = data.market;
      setPricesAt(data.fetchedAt);
      setPriceError(data.missing.length ? `${data.missing.length} stocks have no price right now.` : null);
      // Fill waiting orders, then check price-based badges.
      let s = stateRef.current;
      const p = processPending(s, data.quotes, data.market.open, Date.now());
      s = runEvents(p.state, p.events);
      pushNotes(p.notes);
      const m = applyMarket(s, data.quotes, data.index, Date.now());
      pushNotes(m.notes);
      if (m.state !== stateRef.current) commit(m.state);
    } catch {
      setPriceError("Live prices are unavailable right now. Retrying soon.");
    } finally {
      setLoadingPrices(false);
    }
  }, [commit, pushNotes, runEvents]);

  // Poll faster while the market is open; pause while the tab is hidden.
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const loop = async () => {
      if (document.visibilityState === "visible") await refreshPrices();
      if (stopped) return;
      timer = setTimeout(loop, marketRef.current?.open ? OPEN_POLL_MS : CLOSED_POLL_MS);
    };
    loop();
    const onVis = () => { if (document.visibilityState === "visible") refreshPrices(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, [ready, refreshPrices]);

  const order = useCallback((req: OrderRequest, practiceFill: boolean): OrderResult => {
    const r = placeOrder(stateRef.current, req, {
      quote: quotesRef.current[req.symbol], quotes: quotesRef.current,
      marketOpen: !!marketRef.current?.open, practiceFill, now: Date.now(),
    });
    if (r.ok) commit(runEvents(r.state, r.events));
    return r;
  }, [commit, runEvents]);

  const cancel = useCallback((id: string) => commit(cancelOrder(stateRef.current, id)), [commit]);

  const reset = useCallback(() => {
    const fresh = initialState(Date.now());
    const r = applyEvent(fresh, { type: "visit" }, Date.now());
    const m = applyMarket(r.state, quotesRef.current, index, Date.now());
    commit(m.state);
    setToasts([]);
    setSelected(null);
    setTabRaw("home");
  }, [commit, index]);

  const setTab = useCallback((t: Tab) => {
    setTabRaw(t);
    if (t === "portfolio") dispatch({ type: "portfolio_opened" });
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [dispatch]);

  const selectStock = useCallback((symbol: string | null) => {
    setSelected(symbol);
    if (symbol) dispatch({ type: "stock_selected", symbol });
  }, [dispatch]);

  const value = useMemo<GameCtx>(() => ({
    ready, state, quotes, index, market, pricesAt, priceError, loadingPrices, refreshPrices,
    tab, setTab, selected, selectStock, dispatch, order, cancel, reset,
    toasts, dismissToast, pushToast, lastFill,
  }), [ready, state, quotes, index, market, pricesAt, priceError, loadingPrices, refreshPrices,
    tab, setTab, selected, selectStock, dispatch, order, cancel, reset, toasts, dismissToast, pushToast, lastFill]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
