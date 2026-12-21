// Market data is pluggable. The game only talks to a MarketProvider, so a
// broker API (for example Groww or Upstox) can be added later as another
// provider without touching the UI. Pick one with the MARKET_PROVIDER env var.
import type { HistoryPoint, HistoryRange, Quote, Series } from "../types";

export interface ProviderQuote extends Omit<Quote, "symbol"> {}

export interface MarketProvider {
  name: string;
  /** Latest quote for one provider symbol (e.g. "TCS.NS"). Returns null when unavailable. */
  quote(providerSymbol: string): Promise<ProviderQuote | null>;
  /** Price history for a chart. */
  history(providerSymbol: string, range: HistoryRange): Promise<{ points: HistoryPoint[]; prevClose: number | null } | null>;
  /** About a year of daily closes, oldest first, IST dates. Optional; throws when unavailable. */
  daily?(providerSymbol: string): Promise<Series>;
}
