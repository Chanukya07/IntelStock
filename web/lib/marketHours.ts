// NSE regular session: Monday to Friday, 9:15 AM to 3:30 PM IST, except
// exchange holidays. On an unlisted holiday or halt the feed shows no new
// trades, so callers also check how fresh the last trade is.
import type { MarketStatus } from "./types";

const IST_OFFSET_MIN = 330;
const OPEN_MIN = 9 * 60 + 15;
const CLOSE_MIN = 15 * 60 + 30;
const DAY_MS = 86_400_000;
/** During hours, no trade for this long (and this long after the open) means a holiday or halt. */
const STALE_TRADE_MS = 30 * 60_000;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * NSE trading holidays that fall on weekdays, IST dates.
 * 2026: NSE circular "Trading holidays for the calendar year 2026" (Capital Market,
 * Ref. 172/2025, NSE/CMTR/71775, 12 Dec 2025) plus 15 Jan 2026 (Maharashtra municipal
 * elections, NSE/CMTR/72260, 12 Jan 2026).
 * 2027: NSE had not published its list when this was written, so only the fixed-date
 * national holidays that fall on weekdays are here (26 Jan). Add the rest once NSE
 * publishes them, then add 2027 to HOLIDAY_LIST_COMPLETE.
 */
export const NSE_HOLIDAYS: ReadonlySet<string> = new Set([
  // 2026
  "2026-01-15", // Municipal Corporation elections in Maharashtra
  "2026-01-26", // Republic Day
  "2026-03-03", // Holi
  "2026-03-26", // Shri Ram Navami
  "2026-03-31", // Shri Mahavir Jayanti
  "2026-04-03", // Good Friday
  "2026-04-14", // Dr. Baba Saheb Ambedkar Jayanti
  "2026-05-01", // Maharashtra Day
  "2026-05-28", // Bakri Id
  "2026-06-26", // Muharram
  "2026-09-14", // Ganesh Chaturthi
  "2026-10-02", // Mahatma Gandhi Jayanti
  "2026-10-20", // Dussehra
  "2026-11-10", // Diwali Balipratipada
  "2026-11-24", // Prakash Gurpurb Sri Guru Nanak Dev
  "2026-12-25", // Christmas
  // 2027 (fixed-date holidays only; 1 May, 15 Aug, 2 Oct and 25 Dec fall on weekends)
  "2027-01-26", // Republic Day
]);

/** Years whose full holiday list (moving holidays included) is in NSE_HOLIDAYS. */
const HOLIDAY_LIST_COMPLETE: ReadonlySet<number> = new Set([2026]);

export function istParts(now: number) {
  const d = new Date(now + IST_OFFSET_MIN * 60_000);
  return { day: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.toISOString().slice(0, 10) };
}

/** IST calendar date (YYYY-MM-DD) for a timestamp. */
export function istDate(now: number = Date.now()): string {
  return istParts(now).date;
}

/** Monday to Friday and not a listed NSE holiday. */
function isTradingDay(day: number, date: string): boolean {
  return day >= 1 && day <= 5 && !NSE_HOLIDAYS.has(date);
}

export function inSessionHours(now: number): boolean {
  const { day, minutes, date } = istParts(now);
  return isTradingDay(day, date) && minutes >= OPEN_MIN && minutes < CLOSE_MIN;
}

function nextOpenLabel(now: number): string {
  const { day, minutes, date } = istParts(now);
  let add = isTradingDay(day, date) && minutes < OPEN_MIN ? 0 : 1;
  let next = istParts(now + add * DAY_MS);
  // Holidays and weekends never run 3 weeks in a row; the cap only guards the loop.
  while (!isTradingDay(next.day, next.date) && add < 21) {
    add++;
    next = istParts(now + add * DAY_MS);
  }
  const [y, m, d] = next.date.split("-").map(Number);
  const when = add === 0 ? "today" : add === 1 ? "tomorrow" : add < 7 ? DAYS[next.day] : `${DAYS[next.day]} ${d} ${MONTHS[m - 1]}`;
  const caveat = HOLIDAY_LIST_COMPLETE.has(y) ? "" : " (unless it's an exchange holiday)";
  return `Opens ${when} at 9:15 AM IST${caveat}`;
}

/** lastTradeMs: time of the most recent trade seen in the feed, if any. */
export function marketStatus(now: number, lastTradeMs?: number | null): MarketStatus {
  const hours = inSessionHours(now);
  // During hours, a feed with no trade for 30+ minutes means a holiday or halt. Right after
  // the open the last trade is still yesterday's, so only judge once 30 minutes have passed.
  const { minutes } = istParts(now);
  const sinceOpenMs = (minutes - OPEN_MIN) * 60_000 + (now % 60_000 + 60_000) % 60_000;
  const stale = lastTradeMs != null && now - lastTradeMs > STALE_TRADE_MS && sinceOpenMs > STALE_TRADE_MS;
  if (hours && !stale) return { open: true, label: "Market open", detail: "Closes at 3:30 PM IST" };
  if (hours && stale) return { open: false, label: "Market closed", detail: "No trading today (holiday or halt)" };
  return { open: false, label: "Market closed", detail: nextOpenLabel(now) };
}
