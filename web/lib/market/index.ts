import type { MarketProvider } from "./provider";
import { yahooProvider } from "./yahoo";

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
