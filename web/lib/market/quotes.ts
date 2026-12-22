import { INDEX, STOCKS, STOCK_BY_SYMBOL } from "../stocks";
import type { Quote, QuotesResponse } from "../types";
import { inSessionHours, marketStatus } from "../marketHours";
import { getProvider } from "./index";
import { SharedCache } from "./cache";

// Small in-memory cache so many visitors share one fetch per symbol.
export const TTL_SESSION_MS = 30_000;     // prices move: refresh often in session hours (130 stocks, so not too often)
export const TTL_CLOSED_MS = 300_000;     // market closed: prices don't move
/** A cached quote older than this is flagged stale when a refresh fails. */
export const STALE_AFTER_MS = 120_000;
/** getQuotes answers within about this long, with whatever it has. */
export const DEADLINE_MS = 8_000;
const CONCURRENCY = 16;

const cache = new SharedCache<Quote>();

/** For tests: forget every cached quote, in-flight fetch and remembered failure. */
export function clearQuoteCache(): void {
  cache.clear();
}

function ttl(now: number): number {
  return inSessionHours(now) ? TTL_SESSION_MS : TTL_CLOSED_MS;
}

/** A quote from a failed or unfinished refresh: fine if recent, flagged stale if not. */
function fallback(symbol: string): { quote: Quote | null; fresh: boolean } {
  const e = cache.peek(symbol);
  if (!e) return { quote: null, fresh: false };
  if (Date.now() - e.at < STALE_AFTER_MS) return { quote: e.value, fresh: true };
  return { quote: { ...e.value, stale: true }, fresh: false };
}

async function getQuote(symbol: string, providerSymbol: string): Promise<{ quote: Quote | null; fresh: boolean }> {
  const r = await cache.get(symbol, ttl(Date.now()), async () => {
    const q = await getProvider().quote(providerSymbol);
    return q ? { symbol, ...q } : null;
  });
  if (r.fresh && r.value) return { quote: r.value, fresh: true };
  return fallback(symbol); // keep showing the last good price, flagged if it's old
}

/** symbols: NSE symbols from STOCKS. Unknown symbols are ignored. */
export async function getQuotes(symbols?: string[]): Promise<QuotesResponse> {
  const wanted = (symbols?.length ? symbols : STOCKS.map((s) => s.symbol))
    .filter((s) => Object.hasOwn(STOCK_BY_SYMBOL, s))
    .slice(0, STOCKS.length);
  const unique = Array.from(new Set(wanted));
  const jobs: { symbol: string; provider: string }[] = [
    { symbol: INDEX.symbol, provider: INDEX.yahoo },
    ...unique.map((s) => ({ symbol: s, provider: STOCK_BY_SYMBOL[s].yahoo })),
  ];

  // Overall deadline: answer with partial results rather than keep the visitor waiting.
  // Fetches still running carry on in the background and fill the cache for next time.
  const deadlineAt = Date.now() + DEADLINE_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<"deadline">((resolve) => {
    timer = setTimeout(() => resolve("deadline"), DEADLINE_MS);
  });
  const results = await mapLimit(jobs, CONCURRENCY, async (j) => {
    if (Date.now() >= deadlineAt) return fallback(j.symbol);
    const r = await Promise.race([getQuote(j.symbol, j.provider), deadline]);
    return r === "deadline" ? fallback(j.symbol) : r;
  });
  clearTimeout(timer);

  const [indexResult, ...stockResults] = results;
  const quotes: Record<string, Quote> = {};
  const missing: string[] = [];
  const freshTimes: number[] = [];
  if (indexResult.fresh && indexResult.quote) freshTimes.push(indexResult.quote.time);
  unique.forEach((s, i) => {
    const r = stockResults[i];
    if (r.quote) quotes[s] = r.quote;
    if (!r.fresh) missing.push(s);
    else if (r.quote) freshTimes.push(r.quote.time);
  });
  // Only fresh prices say anything about whether trading is happening right now.
  const times = freshTimes.filter((t) => Number.isFinite(t) && t > 0);
  const lastTrade = times.length ? Math.max(...times) : null;
  const now = Date.now();
  return {
    quotes,
    index: indexResult.quote,
    market: marketStatus(now, lastTrade),
    source: "yahoo",
    fetchedAt: now,
    missing,
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}
