import { INDEX, STOCKS, STOCK_BY_SYMBOL } from "../stocks";
import type { Quote, QuotesResponse } from "../types";
import { marketStatus } from "../marketHours";
import { getProvider } from "./index";

// Small in-memory cache so many visitors share one fetch per symbol.
const TTL_MS = 15_000;
const cache = new Map<string, { at: number; quote: Quote }>();

async function getQuote(symbol: string, providerSymbol: string): Promise<Quote | null> {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.quote;
  const q = await getProvider().quote(providerSymbol);
  if (!q) return hit?.quote ?? null; // keep showing the last good price
  const quote: Quote = { symbol, ...q };
  cache.set(symbol, { at: Date.now(), quote });
  return quote;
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

/** symbols: NSE symbols from STOCKS. Unknown symbols are ignored. */
export async function getQuotes(symbols?: string[]): Promise<QuotesResponse> {
  const wanted = (symbols?.length ? symbols : STOCKS.map((s) => s.symbol))
    .filter((s) => STOCK_BY_SYMBOL[s])
    .slice(0, STOCKS.length);
  const unique = Array.from(new Set(wanted));
  const results = await mapLimit(unique, 8, (s) => getQuote(s, STOCK_BY_SYMBOL[s].yahoo));
  const index = await getQuote(INDEX.symbol, INDEX.yahoo);
  const quotes: Record<string, Quote> = {};
  const missing: string[] = [];
  unique.forEach((s, i) => {
    const q = results[i];
    if (q) quotes[s] = q; else missing.push(s);
  });
  const times = [index?.time, ...Object.values(quotes).map((q) => q.time)].filter((t): t is number => typeof t === "number");
  const lastTrade = times.length ? Math.max(...times) : null;
  return {
    quotes,
    index,
    market: marketStatus(Date.now(), lastTrade),
    source: "yahoo",
    fetchedAt: Date.now(),
    missing,
  };
}
