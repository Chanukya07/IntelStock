// Shared types between the server (API routes) and the client (game UI).

export interface Quote {
  symbol: string;          // NSE symbol, or "NIFTY 50"
  price: number;           // last traded price in INR
  prevClose: number;       // previous session close
  change: number;          // price - prevClose
  changePct: number;       // percent change vs prevClose
  dayHigh: number | null;
  dayLow: number | null;
  high52: number | null;
  low52: number | null;
  volume: number | null;
  time: number;            // last trade time, unix ms
  spark: number[];         // intraday closes (may be empty)
  stale?: boolean;         // true = server could not refresh this price; don't fill orders on it
}

export interface QuotesResponse {
  quotes: Record<string, Quote>;
  index: Quote | null;     // Nifty 50
  market: MarketStatus;
  source: "yahoo";
  fetchedAt: number;
  missing: string[];       // symbols we could not price this time
}

export interface MarketStatus {
  open: boolean;
  label: string;           // e.g. "Market open", "Market closed"
  detail: string;          // e.g. "Opens Tuesday 9:15 AM IST"
}

export interface HistoryPoint { t: number; c: number }
export interface HistoryResponse {
  symbol: string;
  range: HistoryRange;
  points: HistoryPoint[];
  prevClose: number | null;
}
export type HistoryRange = "1d" | "5d" | "1mo" | "6mo" | "1y";

export interface CoachMessage { role: "user" | "assistant"; content: string }

/** Daily closing prices, oldest first. dates are "YYYY-MM-DD" (IST trading day). */
export interface Series { dates: string[]; closes: number[] }

export interface ReturnsResponse {
  series: Record<string, Series>;  // keyed by NSE symbol
  index: Series;                   // NIFTY 50
  missing: string[];               // symbols with no daily data this time
  fetchedAt: number;
}
