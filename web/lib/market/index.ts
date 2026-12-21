import type { MarketProvider } from "./provider";
import type { Series } from "../types";
import { dailySeries, yahooProvider } from "./yahoo";

// To add a broker feed later (e.g. Groww), write a provider in this folder
// that reads its own key from an env var the owner sets in Vercel, register
// it here, and set MARKET_PROVIDER to its name. The key never goes in code.
const PROVIDERS: Record<string, MarketProvider> = {
  yahoo: yahooProvider,
};

export function getProvider(): MarketProvider {
  const name = (process.env.MARKET_PROVIDER ?? "yahoo").toLowerCase();
  return PROVIDERS[name] ?? yahooProvider;
}

/** Daily-close fetcher of the active provider; falls back to Yahoo when it has none. */
export function getDailyFetcher(): (providerSymbol: string) => Promise<Series> {
  const p = getProvider();
  return p.daily ? p.daily.bind(p) : dailySeries;
}
