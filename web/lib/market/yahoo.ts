// Free market data from Yahoo Finance's public chart endpoint.
// NSE prices here can be delayed by a few minutes; the UI says so.
import type { HistoryPoint, HistoryRange } from "../types";
import type { MarketProvider, ProviderQuote } from "./provider";

const HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
const UA = "Mozilla/5.0 (compatible; IntelStock/1.0; +https://github.com/Chanukya07/IntelStock)";

const RANGE_INTERVAL: Record<HistoryRange, string> = {
  "1d": "5m",
  "5d": "15m",
  "1mo": "1d",
  "6mo": "1d",
  "1y": "1wk",
};

interface ChartMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  regularMarketVolume?: number;
  regularMarketTime?: number;
}

interface ChartResult {
  meta?: ChartMeta;
  timestamp?: number[];
  indicators?: { quote?: { close?: (number | null)[] }[] };
}

async function fetchChart(symbol: string, range: string, interval: string): Promise<ChartResult | null> {
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
  for (const host of HOSTS) {
    try {
      const res = await fetch(host + path, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { chart?: { result?: ChartResult[] | null } };
      const result = json.chart?.result?.[0];
      if (result?.meta) return result;
    } catch {
      // try the next host
    }
  }
  return null;
}

function finite(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function toPoints(r: ChartResult): HistoryPoint[] {
  const ts = r.timestamp ?? [];
  const closes = r.indicators?.quote?.[0]?.close ?? [];
  const out: HistoryPoint[] = [];
  for (let i = 0; i < ts.length; i++) {
    const c = closes[i];
    if (finite(c)) out.push({ t: ts[i] * 1000, c: Math.round(c * 100) / 100 });
  }
  return out;
}

export function quoteFromChart(r: ChartResult): ProviderQuote | null {
  const m = r.meta ?? {};
  const points = toPoints(r);
  const price = finite(m.regularMarketPrice) ? m.regularMarketPrice : points.at(-1)?.c;
  const prev = finite(m.chartPreviousClose) ? m.chartPreviousClose : finite(m.previousClose) ? m.previousClose : undefined;
  if (!finite(price) || !finite(prev) || prev <= 0) return null;
  const change = price - prev;
  return {
    price: Math.round(price * 100) / 100,
    prevClose: Math.round(prev * 100) / 100,
    change: Math.round(change * 100) / 100,
    changePct: Math.round((change / prev) * 10000) / 100,
    dayHigh: finite(m.regularMarketDayHigh) ? m.regularMarketDayHigh : null,
    dayLow: finite(m.regularMarketDayLow) ? m.regularMarketDayLow : null,
    high52: finite(m.fiftyTwoWeekHigh) ? m.fiftyTwoWeekHigh : null,
    low52: finite(m.fiftyTwoWeekLow) ? m.fiftyTwoWeekLow : null,
    volume: finite(m.regularMarketVolume) ? m.regularMarketVolume : null,
    time: finite(m.regularMarketTime) ? m.regularMarketTime * 1000 : Date.now(),
    spark: points.map((p) => p.c),
  };
}

export const yahooProvider: MarketProvider = {
  name: "Yahoo Finance",
  async quote(symbol) {
    const r = await fetchChart(symbol, "1d", "5m");
    return r ? quoteFromChart(r) : null;
  },
  async history(symbol, range) {
    const r = await fetchChart(symbol, range, RANGE_INTERVAL[range]);
    if (!r) return null;
    const m = r.meta ?? {};
    const prevClose = range === "1d" && finite(m.chartPreviousClose) ? m.chartPreviousClose : null;
    return { points: toPoints(r), prevClose };
  },
};
