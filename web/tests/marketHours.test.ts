import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { NSE_HOLIDAYS, inSessionHours, istDate, istParts, marketStatus } from "../lib/marketHours.ts";
import { ist } from "./helpers.ts";

// Week of Mon 21 Dec 2026 .. Sun 27 Dec 2026. IST = UTC+5:30.
// Fri 25 Dec 2026 is Christmas, an NSE holiday, so plain-weekday cases use Mon to Thu.
const MON = 21, THU = 24, FRI = 25, SAT = 26, SUN = 27;
const at = (day: number, h: number, m = 0) => ist(2026, 12, day, h, m);

describe("ist helpers", () => {
  test("fixed UTC timestamps map to the right IST wall clock", () => {
    // 04:30 UTC = 10:00 IST
    assert.equal(at(MON, 10), Date.UTC(2026, 11, 21, 4, 30));
    assert.deepEqual(istParts(Date.UTC(2026, 11, 21, 4, 30)), { day: 1, minutes: 600, date: "2026-12-21" });
  });

  test("istDate rolls over at IST midnight", () => {
    assert.equal(istDate(Date.UTC(2026, 11, 21, 18, 29)), "2026-12-21"); // 23:59 IST
    assert.equal(istDate(Date.UTC(2026, 11, 21, 18, 30)), "2026-12-22"); // 00:00 IST
  });
});

describe("marketStatus: session hours", () => {
  test("open at 10:00 IST on a weekday", () => {
    const s = marketStatus(at(MON, 10));
    assert.equal(s.open, true);
    assert.equal(s.label, "Market open");
    assert.match(s.detail, /3:30 PM/);
  });

  test("opens exactly at 9:15 and closes exactly at 15:30", () => {
    assert.equal(marketStatus(at(MON, 9, 14)).open, false);
    assert.equal(marketStatus(at(MON, 9, 15)).open, true);
    assert.equal(marketStatus(at(MON, 15, 29)).open, true);
    assert.equal(marketStatus(at(MON, 15, 30)).open, false);
    assert.equal(inSessionHours(at(THU, 15, 29)), true);
  });

  test("closed at 9:14 and at 15:30 with a market-closed label", () => {
    for (const t of [at(MON, 9, 14), at(MON, 15, 30)]) {
      const s = marketStatus(t);
      assert.equal(s.open, false);
      assert.equal(s.label, "Market closed");
    }
  });

  test("closed on Saturday and Sunday, even at 10:00", () => {
    assert.equal(marketStatus(at(SAT, 10)).open, false);
    assert.equal(marketStatus(at(SUN, 10)).open, false);
    assert.equal(inSessionHours(at(SAT, 12)), false);
  });
});

describe("marketStatus: stale feed", () => {
  test("during hours, no trade for 30+ minutes means closed (holiday or halt)", () => {
    const now = at(THU, 11);
    const s = marketStatus(now, now - 31 * 60_000);
    assert.equal(s.open, false);
    assert.equal(s.label, "Market closed");
    assert.match(s.detail, /holiday/);
  });

  test("a recent trade, or no trade time at all, keeps it open", () => {
    const now = at(THU, 11);
    assert.equal(marketStatus(now, now - 29 * 60_000).open, true);
    assert.equal(marketStatus(now, null).open, true);
    assert.equal(marketStatus(now, undefined).open, true);
  });

  test("outside hours a stale feed shows the next-open label, not the holiday text", () => {
    const now = at(THU, 18);
    const s = marketStatus(now, now - 3 * 3_600_000);
    assert.equal(s.open, false);
    assert.match(s.detail, /^Opens /);
  });
});

describe("marketStatus: next open label", () => {
  const detail = (t: number) => marketStatus(t).detail;

  test("before 9:15 on a weekday: today", () => {
    assert.equal(detail(at(MON, 8)), "Opens today at 9:15 AM IST");
    assert.equal(detail(at(MON, 0, 30)), "Opens today at 9:15 AM IST");
    assert.equal(detail(at(THU, 9, 14)), "Opens today at 9:15 AM IST");
  });

  test("after close Monday to Wednesday: tomorrow", () => {
    for (const day of [MON, 22, 23]) {
      assert.equal(detail(at(day, 16)), "Opens tomorrow at 9:15 AM IST", `day ${day}`);
      assert.equal(detail(at(day, 23, 59)), "Opens tomorrow at 9:15 AM IST", `day ${day} late`);
    }
  });

  test("Friday evening and Saturday: Monday", () => {
    assert.equal(detail(at(FRI, 15, 30)), "Opens Monday at 9:15 AM IST");
    assert.equal(detail(at(FRI, 21)), "Opens Monday at 9:15 AM IST");
    assert.equal(detail(at(SAT, 0, 1)), "Opens Monday at 9:15 AM IST");
    assert.equal(detail(at(SAT, 10)), "Opens Monday at 9:15 AM IST");
  });

  test("Sunday: tomorrow (Monday is the next day)", () => {
    assert.equal(detail(at(SUN, 10)), "Opens tomorrow at 9:15 AM IST");
    assert.equal(detail(at(SUN, 23)), "Opens tomorrow at 9:15 AM IST");
  });
});

describe("marketStatus: right after the open", () => {
  test("a last trade from the previous session doesn't mean 'no trading' in the first 30 minutes", () => {
    const friClose = ist(2026, 12, 18, 15, 29) + 59_000;
    assert.equal(marketStatus(at(MON, 9, 16), friClose).open, true);
    const monClose = at(MON, 15, 29) + 59_000;
    assert.equal(marketStatus(at(22, 9, 15) + 30_000, monClose).open, true);
    assert.equal(marketStatus(at(22, 9, 45), monClose).open, true); // exactly 30 min: still open
  });

  test("more than 30 minutes after 9:15 with no new trade: no trading today", () => {
    const monClose = at(MON, 15, 29) + 59_000;
    const s = marketStatus(at(22, 9, 45) + 1_000, monClose);
    assert.equal(s.open, false);
    assert.match(s.detail, /holiday or halt/);
  });
});

describe("NSE holidays", () => {
  const detail = (t: number) => marketStatus(t).detail;

  test("the list has the fixed-date weekday holidays for 2026 and 2027", () => {
    for (const d of ["2026-01-26", "2026-05-01", "2026-10-02", "2026-12-25", "2027-01-26"]) {
      assert.ok(NSE_HOLIDAYS.has(d), d);
    }
    // These fall on weekends, so they aren't listed.
    for (const d of ["2026-08-15", "2027-05-01", "2027-08-15", "2027-10-02", "2027-12-25"]) {
      assert.equal(NSE_HOLIDAYS.has(d), false, d);
    }
  });

  test("every listed holiday is a weekday", () => {
    for (const d of NSE_HOLIDAYS) {
      const day = new Date(`${d}T00:00:00Z`).getUTCDay();
      assert.ok(day >= 1 && day <= 5, d);
    }
  });

  test("closed all day on a holiday, even with a fresh trade time", () => {
    const xmas = at(FRI, 11);
    assert.equal(inSessionHours(xmas), false);
    const s = marketStatus(xmas, xmas - 60_000);
    assert.equal(s.open, false);
    assert.equal(s.label, "Market closed");
    assert.equal(s.detail, "Opens Monday at 9:15 AM IST");
  });

  test("the day before a holiday points past it", () => {
    assert.equal(detail(at(THU, 16)), "Opens Monday at 9:15 AM IST");
    assert.equal(detail(at(FRI, 8)), "Opens Monday at 9:15 AM IST");
    // Diwali Balipratipada, Tue 10 Nov 2026
    assert.equal(detail(ist(2026, 11, 9, 16)), "Opens Wednesday at 9:15 AM IST");
    assert.equal(inSessionHours(ist(2026, 11, 10, 10)), false);
    assert.equal(inSessionHours(ist(2026, 11, 11, 10)), true);
  });

  test("a year without NSE's full list adds a caveat", () => {
    // Mon 25 Jan 2027 evening: Tue 26 Jan is Republic Day, so next open is Wednesday.
    assert.equal(detail(ist(2027, 1, 25, 16)), "Opens Wednesday at 9:15 AM IST (unless it's an exchange holiday)");
    // Thu 31 Dec 2026 evening: next open is Fri 1 Jan 2027.
    assert.equal(detail(ist(2026, 12, 31, 16)), "Opens tomorrow at 9:15 AM IST (unless it's an exchange holiday)");
    assert.equal(marketStatus(ist(2027, 3, 1, 10)).open, true);
  });
});
