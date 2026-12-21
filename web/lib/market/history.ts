// Chart history and daily closes with a shared in-memory cache, so many
// visitors share one upstream fetch per symbol (and one in flight at a time).
import type { HistoryPoint, HistoryRange, Series } from "../types";
import { getDailyFetcher, getProvider } from "./index";
import { SharedCache } from "./cache";

type History = { points: HistoryPoint[]; prevClose: number | null };

/** Seconds a history range stays fresh; the API route uses the same numbers for the CDN. */
export function historyTtlSeconds(range: HistoryRange): number {
  return range === "1d" ? 60 : 900;
}

const historyCache = new SharedCache<History>();

/** Price history for a chart, or null when it can't be fetched and nothing is cached. */
export async function getHistory(providerSymbol: string, range: HistoryRange): Promise<History | null> {
  const r = await historyCache.get(`${providerSymbol}|${range}`, historyTtlSeconds(range) * 1000, () =>
    getProvider().history(providerSymbol, range),
  );
  return r.value; // the last good copy when a refresh fails
}

const DAILY_TTL_MS = 6 * 60 * 60_000;
const dailyCache = new SharedCache<Series>();

/** About a year of daily closes, or null when unavailable and nothing is cached. */
export async function getDaily(providerSymbol: string): Promise<Series | null> {
  const r = await dailyCache.get(providerSymbol, DAILY_TTL_MS, async () => {
    const series = await getDailyFetcher()(providerSymbol);
    return series.closes.length >= 2 ? series : null;
  });
  return r.value; // the last good copy when a refresh fails
}

/** For tests. */
export function clearHistoryCaches(): void {
  historyCache.clear();
  dailyCache.clear();
}
