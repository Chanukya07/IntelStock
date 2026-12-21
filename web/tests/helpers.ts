// Shared fixtures for the unit tests.
import type { Quote } from "../lib/types.ts";

const IST_OFFSET_MS = 330 * 60_000;

/** Unix ms for a wall-clock time in IST. month is 1-12. */
export function ist(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute) - IST_OFFSET_MS;
}

export function quote(symbol: string, price: number, extra: Partial<Quote> = {}): Quote {
  return {
    symbol, price, prevClose: price, change: 0, changePct: 0,
    dayHigh: null, dayLow: null, high52: null, low52: null, volume: null,
    time: 0, spark: [], ...extra,
  };
}
