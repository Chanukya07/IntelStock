// NSE regular session: Monday to Friday, 9:15 AM to 3:30 PM IST.
// Exchange holidays are not listed here; on a holiday the feed shows no new
// trades, so callers also check how fresh the last trade is.
import type { MarketStatus } from "./types";

const IST_OFFSET_MIN = 330;
const OPEN_MIN = 9 * 60 + 15;
const CLOSE_MIN = 15 * 60 + 30;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function istParts(now: number) {
  const d = new Date(now + IST_OFFSET_MIN * 60_000);
  return { day: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.toISOString().slice(0, 10) };
}

/** IST calendar date (YYYY-MM-DD) for a timestamp. */
export function istDate(now: number = Date.now()): string {
  return istParts(now).date;
}

export function inSessionHours(now: number): boolean {
  const { day, minutes } = istParts(now);
  return day >= 1 && day <= 5 && minutes >= OPEN_MIN && minutes < CLOSE_MIN;
}

function nextOpenLabel(now: number): string {
  const { day, minutes } = istParts(now);
  let add = 0;
  if (day >= 1 && day <= 5 && minutes < OPEN_MIN) add = 0;
  else add = 1;
  let next = (day + add) % 7;
  while (next === 0 || next === 6) { next = (next + 1) % 7; add++; }
  const when = add === 0 ? "today" : add === 1 ? "tomorrow" : DAYS[next];
  return `Opens ${when} at 9:15 AM IST`;
}

/** lastTradeMs: time of the most recent trade seen in the feed, if any. */
export function marketStatus(now: number, lastTradeMs?: number | null): MarketStatus {
  const hours = inSessionHours(now);
  // During hours, a feed with no trade for 30+ minutes means a holiday or halt.
  const stale = lastTradeMs != null && now - lastTradeMs > 30 * 60_000;
  if (hours && !stale) return { open: true, label: "Market open", detail: "Closes at 3:30 PM IST" };
  if (hours && stale) return { open: false, label: "Market closed", detail: "No trading today (holiday or halt)" };
  return { open: false, label: "Market closed", detail: nextOpenLabel(now) };
}
