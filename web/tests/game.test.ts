import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  BADGES, CHARGE_RATE, DAILY_TRADE_XP_CAP, LEVELS, MAX_QTY, MISSION_POOL, RISK_REVIEW_XP, START_CASH, TUTORIAL_STEPS, TUTORIAL_XP,
  applyEvent, applyMarket, availableCash, cancelOrder, chargesFor, initialState, levelFor, loadState, portfolioSummary,
  maxHoldingWeight, missionsFor, pendingSellQty, placeOrder, processPending, reservedCash,
  type Fill, type GameEvent, type GameState, type Note, type OrderRequest,
} from "../lib/game.ts";
import type { Quote } from "../lib/types.ts";
import { LESSON_IDS } from "../lib/lessonMeta.ts";
import { LESSONS } from "../lib/lessons.ts";
import { ist, quote } from "./helpers.ts";

// Monday 21 Dec 2026, 10:00 IST: market hours.
const NOW = ist(2026, 12, 21, 10, 0);

function ctx(symbol: string, price: number | null, opts: { open?: boolean; practice?: boolean; quotes?: Record<string, Quote>; now?: number } = {}) {
  const q = price == null ? undefined : quote(symbol, price);
  return {
    quote: q,
    quotes: opts.quotes ?? (q ? { [symbol]: q } : {}),
    marketOpen: opts.open ?? true,
    practiceFill: opts.practice ?? false,
    now: opts.now ?? NOW,
  };
}

function order(s: GameState, req: OrderRequest, price: number | null, opts: Parameters<typeof ctx>[2] = {}) {
  return placeOrder(s, req, ctx(req.symbol, price, opts));
}

/** Place a market order and run its events through applyEvent, like the app does. */
function trade(s: GameState, symbol: string, side: "buy" | "sell", qty: number, price: number, now = NOW) {
  const r = order(s, { symbol, side, kind: "market", qty }, price, { now });
  assert.equal(r.ok, true, r.error);
  let state = r.state;
  const notes: Note[] = [];
  for (const ev of r.events) {
    const a = applyEvent(state, ev, now);
    state = a.state;
    notes.push(...a.notes);
  }
  return { state, notes, fill: r.fill as Fill };
}

function fakeFill(symbol: string, side: "buy" | "sell" = "buy", n = 1): Fill {
  return { id: `X${n}`, symbol, side, kind: "market", qty: 1, price: 100, charges: 0.1, at: NOW, practice: false, realized: side === "sell" ? 0 : null };
}

function applyAll(s: GameState, events: GameEvent[], now = NOW) {
  const notes: Note[] = [];
  for (const ev of events) {
    const r = applyEvent(s, ev, now);
    s = r.state;
    notes.push(...r.notes);
  }
  return { state: s, notes };
}

// ---------------------------------------------------------------- setup

describe("initialState", () => {
  test("starts with ₹10 lakh cash and nothing else", () => {
    const s = initialState(NOW);
    assert.equal(START_CASH, 1_000_000);
    assert.equal(s.cash, START_CASH);
    assert.deepEqual(s.holdings, {});
    assert.deepEqual(s.pending, []);
    assert.deepEqual(s.fills, []);
    assert.equal(s.xp, 0);
    assert.equal(s.realizedTotal, 0);
    assert.equal(s.missions.date, "2026-12-21");
    assert.equal(s.version, 1);
  });

  test("charges are 0.1% rounded to paise", () => {
    assert.equal(CHARGE_RATE, 0.001);
    assert.equal(chargesFor(35_000), 35);
    assert.equal(chargesFor(1234.5), 1.23);
  });
});

// ---------------------------------------------------------------- market orders

describe("market buy", () => {
  // Average cost includes buy charges (value + charges) / qty and is stored unrounded,
  // so realized + unrealized always adds up to the total P&L.
  test("fills when the market is open, deducts value + 0.1% charges and sets avg incl. charges", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500);
    assert.equal(r.ok, true);
    assert.ok(r.fill);
    assert.equal(r.pending, undefined);
    assert.equal(r.fill.price, 3500);
    assert.equal(r.fill.charges, 35);
    assert.equal(r.fill.practice, false);
    assert.equal(r.fill.realized, null);
    assert.equal(r.state.cash, START_CASH - 35_000 - 35);
    assert.deepEqual(r.state.holdings.TCS, { qty: 10, avg: 3503.5, firstBought: NOW }); // (35,000 + 35) / 10
    assert.equal(r.state.fills.length, 1);
    assert.deepEqual(r.events.map((e) => e.type), ["order_placed", "trade"]);
  });

  test("a second buy averages the price", () => {
    const a = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500);
    const b = order(a.state, { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3600);
    assert.equal(b.ok, true);
    assert.equal(b.state.holdings.TCS.qty, 20);
    assert.equal(b.state.holdings.TCS.avg, 3553.55); // (35,035 + 36,036) / 20
    assert.equal(b.state.holdings.TCS.firstBought, NOW);
    assert.equal(b.state.cash, START_CASH - 35_035 - 36_036);
  });

  test("unequal lots average by quantity", () => {
    const a = order(initialState(NOW), { symbol: "ITC", side: "buy", kind: "market", qty: 30 }, 400);
    const b = order(a.state, { symbol: "ITC", side: "buy", kind: "market", qty: 10 }, 440);
    assert.ok(Math.abs(b.state.holdings.ITC.avg - 410.41) < 1e-9); // (12,012 + 4,404.4) / 40
  });

  test("fails with no price", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 1 }, null);
    assert.equal(r.ok, false);
    assert.match(r.error ?? "", /No price/);
  });

  test("fails for an unknown stock", () => {
    const r = order(initialState(NOW), { symbol: "NOTASTOCK", side: "buy", kind: "market", qty: 1 }, 100);
    assert.equal(r.ok, false);
    assert.match(r.error ?? "", /Unknown stock/);
  });
});

describe("market sell", () => {
  test("computes realized P&L after charges and removes the holding at zero", () => {
    const a = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500);
    const r = order(a.state, { symbol: "TCS", side: "sell", kind: "market", qty: 10 }, 3700);
    assert.equal(r.ok, true);
    assert.ok(r.fill);
    // (3700 - 3503.5) * 10 - 0.1% of 37,000: buy charges are part of the cost
    assert.equal(r.fill.realized, 1965 - 37);
    assert.equal(r.fill.charges, 37);
    assert.equal(r.state.realizedTotal, 1928);
    // realized now equals the true cash profit
    assert.equal(r.state.realizedTotal, r.state.cash - START_CASH);
    assert.equal(r.state.holdings.TCS, undefined);
    assert.equal(r.state.cash, START_CASH - 35_035 + 37_000 - 37);
  });

  test("partial sell keeps the rest at the same avg", () => {
    const a = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500);
    const r = order(a.state, { symbol: "TCS", side: "sell", kind: "market", qty: 4 }, 3400);
    assert.equal(r.ok, true);
    assert.equal(r.fill?.realized, -414 - 13.6); // (3400 - 3503.5) * 4 - 13.6
    assert.deepEqual(r.state.holdings.TCS, { qty: 6, avg: 3503.5, firstBought: NOW });
  });

  test("cannot sell more than owned", () => {
    const a = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500);
    const r = order(a.state, { symbol: "TCS", side: "sell", kind: "market", qty: 11 }, 3500);
    assert.equal(r.ok, false);
    assert.match(r.error ?? "", /up to 10 shares/);
    assert.equal(r.state, a.state);
  });

  test("cannot sell a stock not owned", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "sell", kind: "market", qty: 1 }, 3500);
    assert.equal(r.ok, false);
    assert.match(r.error ?? "", /don't own this stock/);
  });
});

// ---------------------------------------------------------------- cash checks

describe("cash checks", () => {
  test("cannot buy beyond cash once charges are included", () => {
    const s = initialState(NOW);
    // 1000 x ₹1000 = ₹10,00,000 + ₹1,000 charges > ₹10,00,000
    const over = order(s, { symbol: "ITC", side: "buy", kind: "market", qty: 1000 }, 1000);
    assert.equal(over.ok, false);
    assert.match(over.error ?? "", /Not enough cash/);
    // 999 x ₹1000 = ₹9,99,000 + ₹999 = ₹9,99,999 fits
    const ok = order(s, { symbol: "ITC", side: "buy", kind: "market", qty: 999 }, 1000);
    assert.equal(ok.ok, true);
    assert.equal(ok.state.cash, 1);
  });

  test("cash reserved for waiting buy orders cannot be spent twice", () => {
    const s = initialState(NOW);
    // Limit buy below market: queues and reserves 500 x 1000 + 500 charges.
    const lim = order(s, { symbol: "ITC", side: "buy", kind: "limit", qty: 500, price: 1000 }, 1100);
    assert.equal(lim.ok, true);
    assert.ok(lim.pending);
    assert.equal(reservedCash(lim.state), 500_500);
    assert.equal(availableCash(lim.state), 499_500);
    assert.equal(lim.state.cash, START_CASH);

    const tooMuch = order(lim.state, { symbol: "HDFCBANK", side: "buy", kind: "market", qty: 500 }, 1000);
    assert.equal(tooMuch.ok, false);
    assert.match(tooMuch.error ?? "", /Not enough cash/);

    const fits = order(lim.state, { symbol: "HDFCBANK", side: "buy", kind: "market", qty: 499 }, 1000);
    assert.equal(fits.ok, true);
  });

  test("a waiting market buy (AMO) reserves at the current quote", () => {
    const s = initialState(NOW);
    const amo = order(s, { symbol: "ITC", side: "buy", kind: "market", qty: 100 }, 400, { open: false });
    assert.equal(amo.ok, true);
    const q = { ITC: quote("ITC", 400) };
    assert.equal(reservedCash(amo.state, q), 40_040);
    assert.equal(availableCash(amo.state, q), START_CASH - 40_040);
  });

  test("cancelOrder releases reserved cash", () => {
    const lim = order(initialState(NOW), { symbol: "ITC", side: "buy", kind: "limit", qty: 10, price: 300 }, 400);
    const c = cancelOrder(lim.state, lim.pending!.id);
    assert.equal(c.pending.length, 0);
    assert.equal(reservedCash(c), 0);
  });
});

// ---------------------------------------------------------------- validation

describe("quantity and order validation", () => {
  const s = initialState(NOW);
  for (const [label, qty] of [["zero", 0], ["negative", -5], ["decimal", 1.5], ["NaN", Number.NaN]] as const) {
    test(`rejects ${label} quantity`, () => {
      const r = order(s, { symbol: "TCS", side: "buy", kind: "market", qty }, 3500);
      assert.equal(r.ok, false);
      assert.match(r.error ?? "", /whole number/);
      assert.equal(r.state, s);
      assert.deepEqual(r.events, []);
    });
  }

  test("rejects quantity over MAX_QTY", () => {
    const r = order(s, { symbol: "ITC", side: "buy", kind: "market", qty: MAX_QTY + 1 }, 1);
    assert.equal(r.ok, false);
    assert.match(r.error ?? "", /at most/);
  });

  test("accepts exactly MAX_QTY when affordable", () => {
    const r = order(s, { symbol: "ITC", side: "buy", kind: "market", qty: MAX_QTY }, 5);
    assert.equal(r.ok, true);
    assert.equal(r.state.holdings.ITC.qty, MAX_QTY);
  });

  test("stop-loss is only for selling", () => {
    const r = order(s, { symbol: "TCS", side: "buy", kind: "stop", qty: 1, price: 3000 }, 3500);
    assert.equal(r.ok, false);
    assert.match(r.error ?? "", /stop-loss/i);
  });

  test("limit and stop need a positive price", () => {
    const own = order(s, { symbol: "TCS", side: "buy", kind: "market", qty: 5 }, 3500).state;
    for (const price of [0, -10, null, Number.NaN]) {
      const lim = order(s, { symbol: "TCS", side: "buy", kind: "limit", qty: 1, price }, 3500);
      assert.equal(lim.ok, false, `limit price ${price}`);
      assert.match(lim.error ?? "", /limit price/);
      const stop = order(own, { symbol: "TCS", side: "sell", kind: "stop", qty: 1, price }, 3500);
      assert.equal(stop.ok, false, `stop price ${price}`);
      assert.match(stop.error ?? "", /trigger price/);
    }
  });
});

// ---------------------------------------------------------------- limit and stop orders

describe("limit orders", () => {
  test("a limit buy below market queues when open, then fills via processPending when price drops", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "limit", qty: 10, price: 3400 }, 3500);
    assert.equal(r.ok, true);
    assert.equal(r.fill, undefined);
    assert.ok(r.pending);
    assert.equal(r.pending.amo, false);
    assert.equal(r.pending.price, 3400);
    assert.equal(r.state.cash, START_CASH);
    assert.deepEqual(r.events.map((e) => e.type), ["order_placed"]);

    const still = processPending(r.state, { TCS: quote("TCS", 3450) }, true, NOW + 60_000);
    assert.equal(still.state.pending.length, 1);
    assert.equal(still.events.length, 0);

    const later = NOW + 120_000;
    const p = processPending(r.state, { TCS: quote("TCS", 3390) }, true, later);
    assert.equal(p.state.pending.length, 0);
    assert.equal(p.events.length, 1);
    assert.equal(p.events[0].type, "trade");
    const fill = p.state.fills[0];
    assert.equal(fill.kind, "limit");
    assert.equal(fill.price, 3390);
    assert.equal(fill.at, later);
    assert.equal(p.state.holdings.TCS.qty, 10);
    assert.ok(Math.abs(p.state.holdings.TCS.avg - 3393.39) < 1e-9); // (33,900 + 33.9) / 10, stored unrounded
    assert.equal(p.state.cash, START_CASH - 33_900 - 33.9);
    assert.equal(p.notes[0].kind, "info");
    assert.match(p.notes[0].text, /Limit order filled/);
  });

  test("a limit buy at or above market fills at once at the market price", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "limit", qty: 1, price: 3600 }, 3500);
    assert.ok(r.fill);
    assert.equal(r.fill.price, 3500);
  });

  test("a limit sell fills when price rises to the limit", () => {
    const own = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500).state;
    const r = order(own, { symbol: "TCS", side: "sell", kind: "limit", qty: 10, price: 3700 }, 3500);
    assert.ok(r.pending);
    const p = processPending(r.state, { TCS: quote("TCS", 3710) }, true, NOW);
    assert.equal(p.state.holdings.TCS, undefined);
    assert.equal(p.state.fills[0].price, 3710);
  });
});

describe("stop-loss orders", () => {
  test("triggers when the price falls to the trigger", () => {
    const own = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500).state;
    const r = order(own, { symbol: "TCS", side: "sell", kind: "stop", qty: 10, price: 3300 }, 3500);
    assert.equal(r.ok, true);
    assert.ok(r.pending);
    assert.equal(r.events[0].type, "order_placed");

    const above = processPending(r.state, { TCS: quote("TCS", 3301) }, true, NOW);
    assert.equal(above.state.pending.length, 1);

    const at = processPending(r.state, { TCS: quote("TCS", 3300) }, true, NOW);
    assert.equal(at.state.pending.length, 0);
    assert.equal(at.state.holdings.TCS, undefined);
    const fill = at.state.fills[0];
    assert.equal(fill.kind, "stop");
    assert.equal(fill.realized, -2035 - 33); // (3300 - 3503.5) * 10 - 33
    assert.match(at.notes[0].text, /Stop-loss filled/);
  });

  test("a stop at or above the current price is rejected (it would sell at once)", () => {
    const own = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500).state;
    for (const price of [3500, 3600]) {
      for (const opts of [{}, { open: false, practice: true }]) {
        const r = order(own, { symbol: "TCS", side: "sell", kind: "stop", qty: 10, price }, 3500, opts);
        assert.equal(r.ok, false);
        assert.equal(r.fill, undefined);
        assert.equal(r.state, own);
        assert.equal(r.error, "Set the trigger below the current price (₹3,500.00).");
      }
    }
    const ok = order(own, { symbol: "TCS", side: "sell", kind: "stop", qty: 10, price: 3499.95 }, 3500);
    assert.equal(ok.ok, true);
    assert.ok(ok.pending);
  });
});

// ---------------------------------------------------------------- market closed

describe("market closed", () => {
  test("practiceFill=false queues an after-market order (amo=true)", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 5 }, 3500, { open: false, practice: false });
    assert.equal(r.ok, true);
    assert.equal(r.fill, undefined);
    assert.ok(r.pending);
    assert.equal(r.pending.amo, true);
    assert.equal(r.pending.price, null);
    assert.equal(r.state.cash, START_CASH);
    assert.deepEqual(r.events, [{ type: "order_placed", order: r.pending, kind: "market", amo: true }]);
  });

  test("practiceFill=true fills at the last price and marks it practice", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 5 }, 3500, { open: false, practice: true });
    assert.ok(r.fill);
    assert.equal(r.fill.practice, true);
    assert.equal(r.state.holdings.TCS.qty, 5);
  });

  test("processPending does nothing when the market is closed", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 5 }, 3500, { open: false });
    const p = processPending(r.state, { TCS: quote("TCS", 3000) }, false, NOW);
    assert.equal(p.state, r.state);
    assert.deepEqual(p.events, []);
    assert.deepEqual(p.notes, []);
  });

  test("an AMO fills at the market price once the market opens", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 5 }, 3500, { open: false });
    const p = processPending(r.state, { TCS: quote("TCS", 3520) }, true, NOW);
    assert.equal(p.state.pending.length, 0);
    assert.equal(p.state.fills[0].price, 3520);
    assert.equal(p.state.fills[0].practice, false);
  });

  test("processPending cancels a buy if cash is no longer enough", () => {
    // AMO for 900 shares at ₹1000 (₹9,00,900 incl. charges) ...
    const r = order(initialState(NOW), { symbol: "ITC", side: "buy", kind: "market", qty: 900 }, 1000, { open: false });
    assert.ok(r.pending);
    // ... but the stock opens at ₹1200: ₹10,80,000 > ₹10,00,000 cash.
    const p = processPending(r.state, { ITC: quote("ITC", 1200) }, true, NOW);
    assert.equal(p.state.pending.length, 0);
    assert.deepEqual(p.state.holdings, {});
    assert.equal(p.state.cash, START_CASH);
    assert.deepEqual(p.events, []);
    assert.equal(p.notes.length, 1);
    assert.equal(p.notes[0].kind, "error");
    assert.match(p.notes[0].text, /Cancelled your buy order for ITC/);
  });

  test("processPending skips orders with no price yet", () => {
    const r = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 5 }, 3500, { open: false });
    const p = processPending(r.state, {}, true, NOW);
    assert.equal(p.state.pending.length, 1);
  });
});

describe("pendingSellQty", () => {
  test("prevents double-selling shares already in waiting sell orders", () => {
    const own = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500).state;
    const stop = order(own, { symbol: "TCS", side: "sell", kind: "stop", qty: 6, price: 3000 }, 3500);
    assert.ok(stop.pending);
    assert.equal(pendingSellQty(stop.state, "TCS"), 6);
    assert.equal(pendingSellQty(stop.state, "ITC"), 0);

    const five = order(stop.state, { symbol: "TCS", side: "sell", kind: "market", qty: 5 }, 3500);
    assert.equal(five.ok, false);
    assert.match(five.error ?? "", /up to 4 shares/);

    const four = order(stop.state, { symbol: "TCS", side: "sell", kind: "market", qty: 4 }, 3500);
    assert.equal(four.ok, true);
    assert.equal(four.state.holdings.TCS.qty, 6);

    // A second waiting sell is limited too.
    const more = order(stop.state, { symbol: "TCS", side: "sell", kind: "limit", qty: 5, price: 4000 }, 3500);
    assert.equal(more.ok, false);
  });

  test("a stop whose shares were sold meanwhile is cancelled, not filled", () => {
    const own = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 10 }, 3500).state;
    const stop = order(own, { symbol: "TCS", side: "sell", kind: "stop", qty: 10, price: 3000 }, 3500).state;
    // Shares disappear by some other route (e.g. an older saved state); the stop must not go negative.
    const gone: GameState = { ...stop, holdings: {} };
    const p = processPending(gone, { TCS: quote("TCS", 2900) }, true, NOW);
    assert.equal(p.state.pending.length, 0);
    assert.equal(p.notes[0].kind, "error");
    assert.deepEqual(p.state.holdings, {});
  });
});

// ---------------------------------------------------------------- events: visits and streaks

describe("applyEvent: visit streak", () => {
  const d1 = ist(2026, 12, 21, 10), d2 = ist(2026, 12, 22, 9), d4 = ist(2026, 12, 24, 20);

  test("first visit gives 10 XP and a 1-day streak", () => {
    const r = applyEvent(initialState(d1), { type: "visit" }, d1);
    assert.equal(r.state.xp, 10);
    assert.deepEqual(r.state.streak, { last: "2026-12-21", count: 1 });
    assert.equal(r.notes[0].kind, "xp");
  });

  test("same day does not give XP twice", () => {
    const a = applyEvent(initialState(d1), { type: "visit" }, d1);
    const b = applyEvent(a.state, { type: "visit" }, d1 + 5 * 3_600_000);
    assert.equal(b.state.xp, 10);
    assert.equal(b.state.streak.count, 1);
    assert.deepEqual(b.notes, []);
  });

  test("next day adds 1 to the streak, a gap resets it", () => {
    const a = applyEvent(initialState(d1), { type: "visit" }, d1);
    const b = applyEvent(a.state, { type: "visit" }, d2);
    assert.deepEqual(b.state.streak, { last: "2026-12-22", count: 2 });
    assert.equal(b.state.xp, 20);
    assert.match(b.notes[0].text, /2-day streak/);
    const c = applyEvent(b.state, { type: "visit" }, d4);
    assert.deepEqual(c.state.streak, { last: "2026-12-24", count: 1 });
    assert.equal(c.state.xp, 30);
  });

  test("the day changes at IST midnight, not UTC midnight", () => {
    // 23:50 IST Mon and 00:10 IST Tue are 20 minutes apart.
    const late = ist(2026, 12, 21, 23, 50), early = ist(2026, 12, 22, 0, 10);
    const a = applyEvent(initialState(late), { type: "visit" }, late);
    const b = applyEvent(a.state, { type: "visit" }, early);
    assert.equal(b.state.streak.count, 2);
  });

  test("3-day streak unlocks On a Roll once", () => {
    let s = initialState(d1);
    for (const day of [21, 22, 23]) s = applyEvent(s, { type: "visit" }, ist(2026, 12, day, 10)).state;
    assert.equal(s.streak.count, 3);
    assert.ok(s.badges.streak3);
    const xp = s.xp;
    s = applyEvent(s, { type: "visit" }, ist(2026, 12, 23, 18)).state;
    assert.equal(s.xp, xp);
  });
});

// ---------------------------------------------------------------- trade XP cap

describe("applyEvent: daily trade XP cap", () => {
  test(`only the first ${DAILY_TRADE_XP_CAP} trades a day earn XP, and the cap resets the next day`, () => {
    let s = initialState(NOW);
    let tradeXpNotes = 0;
    for (let i = 0; i < DAILY_TRADE_XP_CAP + 3; i++) {
      const r = applyEvent(s, { type: "trade", fill: fakeFill("TCS", "buy", i), newSector: false }, NOW + i * 1000);
      s = r.state;
      tradeXpNotes += r.notes.filter((n) => n.kind === "xp" && /^\+15 XP · Bought/.test(n.text)).length;
    }
    assert.equal(tradeXpNotes, DAILY_TRADE_XP_CAP);
    assert.equal(s.stats.tradeXpCount, DAILY_TRADE_XP_CAP);
    assert.equal(s.stats.tradeXpDate, "2026-12-21");

    const tomorrow = ist(2026, 12, 22, 11);
    const r = applyEvent(s, { type: "trade", fill: fakeFill("TCS", "sell", 99), newSector: false }, tomorrow);
    assert.equal(r.state.stats.tradeXpCount, 1);
    assert.equal(r.state.stats.tradeXpDate, "2026-12-22");
    assert.ok(r.notes.some((n) => /^\+15 XP · Sold TCS/.test(n.text)));
  });
});

// ---------------------------------------------------------------- missions

function dateWithMission(id: string): string {
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
    if (missionsFor(d).some((m) => m.id === id)) return d;
  }
  throw new Error(`no date with mission ${id}`);
}

describe("missions", () => {
  test("missionsFor returns 3 distinct pool missions, the same every time for a date", () => {
    const ids = new Set(MISSION_POOL.map((m) => m.id));
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const d = new Date(Date.UTC(2026, 11, 1) + i * 86_400_000).toISOString().slice(0, 10);
      const a = missionsFor(d);
      assert.equal(a.length, 3);
      assert.equal(new Set(a.map((m) => m.id)).size, 3, `duplicates on ${d}`);
      for (const m of a) assert.ok(ids.has(m.id));
      assert.deepEqual(missionsFor(d), a);
      seen.add(a.map((m) => m.id).join(","));
    }
    assert.ok(seen.size > 1, "missions should vary between days");
  });

  test("missionsFor does not change the shared pool", () => {
    const before = MISSION_POOL.map((m) => m.id).join(",");
    missionsFor("2026-12-21");
    assert.equal(MISSION_POOL.map((m) => m.id).join(","), before);
  });

  test("completing a mission awards its XP once", () => {
    const date = dateWithMission("chart");
    const now = Date.parse(date + "T06:00:00Z"); // 11:30 IST that day
    const mission = MISSION_POOL.find((m) => m.id === "chart")!;
    const r = applyAll(initialState(now), [
      { type: "chart_viewed", symbol: "TCS" },
      { type: "chart_viewed", symbol: "INFY" },
    ], now);
    assert.deepEqual(r.state.missions, { date, done: ["chart"] });
    assert.equal(r.notes.filter((n) => n.kind === "mission").length, 1);
    assert.equal(r.state.xp, mission.xp);
    assert.equal(r.state.stats.chartsViewed, 2);
  });

  test("a mission done yesterday can be done again today", () => {
    const date = dateWithMission("chart");
    const now = Date.parse(date + "T06:00:00Z");
    const s = applyEvent(initialState(now), { type: "chart_viewed", symbol: "TCS" }, now).state;
    const next = now + 86_400_000;
    const r = applyEvent(s, { type: "coach_used" }, next);
    assert.equal(r.state.missions.date, new Date(next + 330 * 60_000).toISOString().slice(0, 10));
    assert.ok(!r.state.missions.done.includes("chart"));
  });
});

// ---------------------------------------------------------------- tutorial

describe("tutorial: guided first trade", () => {
  test("advances step by step and pays XP once", () => {
    let s = initialState(NOW);
    s = applyEvent(s, { type: "portfolio_opened" }, NOW).state;
    assert.equal(s.tutorial.step, 0, "opening the portfolio early does nothing");

    s = applyEvent(s, { type: "tutorial_start" }, NOW).state;
    assert.equal(s.tutorial.step, 1);
    s = applyEvent(s, { type: "stock_selected", symbol: "TCS" }, NOW).state;
    assert.equal(s.tutorial.step, 2);
    s = applyEvent(s, { type: "order_placed", order: null, kind: "limit", amo: false }, NOW).state;
    assert.equal(s.tutorial.step, 2, "a waiting order does not move the tutorial on");
    s = trade(s, "TCS", "buy", 5, 3500).state;
    assert.equal(s.tutorial.step, 3);
    assert.equal(s.tutorial.done, false);
    const xpBefore = s.xp;

    const done = applyEvent(s, { type: "portfolio_opened" }, NOW);
    assert.equal(done.state.tutorial.step, 4);
    assert.equal(done.state.tutorial.done, true);
    const firstSteps = BADGES.find((b) => b.id === "first_steps")!;
    const missionXp = done.notes.filter((n) => n.kind === "xp" && n.text.endsWith("Daily mission"))
      .reduce((sum, n) => sum + Number(/\+(\d+)/.exec(n.text)![1]), 0);
    assert.equal(done.state.xp, xpBefore + TUTORIAL_XP + firstSteps.xp + missionXp);
    assert.ok(done.state.badges.first_steps);
    assert.ok(done.notes.some((n) => n.kind === "xp" && n.text.includes(`+${TUTORIAL_XP} XP`)));

    const again = applyEvent(done.state, { type: "portfolio_opened" }, NOW + 1000);
    assert.equal(again.state.xp, done.state.xp);
    assert.deepEqual(again.notes, []);
    const restart = applyEvent(done.state, { type: "tutorial_start" }, NOW + 1000);
    assert.equal(restart.state.tutorial.step, 4);
  });

  test("a trade also moves the tutorial to the portfolio step", () => {
    let s = applyEvent(initialState(NOW), { type: "tutorial_start" }, NOW).state;
    s = trade(s, "TCS", "buy", 5, 3500).state;
    assert.equal(s.tutorial.step, 3);
  });
});

// ---------------------------------------------------------------- badges

describe("badges", () => {
  test("first_trade is awarded once", () => {
    const a = trade(initialState(NOW), "TCS", "buy", 1, 3500);
    assert.equal(a.state.badges.first_trade, NOW);
    assert.equal(a.notes.filter((n) => n.kind === "badge" && n.text.includes("First Trade")).length, 1);

    const later = NOW + 60_000;
    const b = trade(a.state, "TCS", "buy", 1, 3500, later);
    assert.equal(b.state.badges.first_trade, NOW, "earned time does not change");
    assert.equal(b.notes.filter((n) => n.text.includes("First Trade")).length, 0);
  });

  test("diversified needs 3 sectors and is awarded once", () => {
    let s = trade(initialState(NOW), "TCS", "buy", 1, 3500).state;      // IT
    s = trade(s, "INFY", "buy", 1, 1500).state;                         // IT again
    assert.equal(s.badges.diversified, undefined);
    s = trade(s, "HDFCBANK", "buy", 1, 1700).state;                     // Banking
    assert.equal(s.badges.diversified, undefined);
    const third = trade(s, "ITC", "buy", 1, 400);                       // FMCG
    assert.ok(third.state.badges.diversified);
    assert.equal(third.notes.filter((n) => n.text.includes("Diversified")).length, 1);
    const fourth = trade(third.state, "RELIANCE", "buy", 1, 1300, NOW + 1);
    assert.equal(fourth.notes.filter((n) => n.text.includes("Diversified")).length, 0);
    assert.equal(fourth.state.badges.diversified, third.state.badges.diversified);
  });

  test("badge XP is added to the player's XP", () => {
    const a = trade(initialState(NOW), "TCS", "buy", 1, 3500);
    const firstTrade = BADGES.find((b) => b.id === "first_trade")!;
    // 15 trade XP + first_trade badge + any mission the date happens to include
    const missionXp = a.notes.filter((n) => n.kind === "xp" && n.text.endsWith("Daily mission"))
      .reduce((sum, n) => sum + Number(/\+(\d+)/.exec(n.text)![1]), 0);
    assert.equal(a.state.xp, 15 + firstTrade.xp + missionXp);
  });

  test("every badge id is unique", () => {
    assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length);
  });
});

// ---------------------------------------------------------------- lessons

describe("lesson_done", () => {
  test("gives 40 XP the first time and +20 for a first perfect score", () => {
    const now = NOW;
    const a = applyEvent(initialState(now), { type: "lesson_done", id: "what-is-a-share", score: 2, total: 3 }, now);
    const lessonXp = a.notes.filter((n) => n.text.endsWith("Lesson complete"));
    assert.equal(lessonXp.length, 1);
    assert.match(lessonXp[0].text, /^\+40 XP/);
    const b = applyEvent(a.state, { type: "lesson_done", id: "what-is-a-share", score: 3, total: 3 }, now);
    assert.ok(!b.notes.some((n) => n.text.endsWith("Lesson complete")));
    assert.ok(b.notes.some((n) => /^\+20 XP · Perfect quiz/.test(n.text)));
    const c = applyEvent(b.state, { type: "lesson_done", id: "what-is-a-share", score: 3, total: 3 }, now);
    assert.ok(!c.notes.some((n) => /Perfect quiz/.test(n.text)));
    // Best score is kept.
    const d = applyEvent(c.state, { type: "lesson_done", id: "what-is-a-share", score: 1, total: 3 }, now);
    assert.equal(d.state.lessonsDone["what-is-a-share"].score, 3);
  });
});

// ---------------------------------------------------------------- levels

describe("levelFor", () => {
  test("boundaries", () => {
    assert.deepEqual(levelFor(0), { level: 1, title: "Rookie", next: LEVELS[1], progress: 0 });
    assert.equal(levelFor(99).level, 1);
    assert.equal(levelFor(100).level, 2);
    assert.equal(levelFor(100).title, "Learner");
    assert.equal(levelFor(100).progress, 0);
    assert.equal(levelFor(175).progress, 0.5);
    assert.equal(levelFor(249).level, 2);
    assert.equal(levelFor(250).level, 3);
    const last = LEVELS.at(-1)!;
    assert.equal(levelFor(last.xp - 1).level, LEVELS.length - 1);
    assert.deepEqual(levelFor(last.xp), { level: LEVELS.length, title: last.title, next: null, progress: 1 });
    assert.equal(levelFor(1_000_000).level, LEVELS.length);
  });

  test("negative XP stays at level 1 with progress clamped to 0", () => {
    const l = levelFor(-50);
    assert.equal(l.level, 1);
    assert.equal(l.progress, 0);
  });

  test("LEVELS are in increasing XP order", () => {
    for (let i = 1; i < LEVELS.length; i++) assert.ok(LEVELS[i].xp > LEVELS[i - 1].xp);
  });

  test("a level-up note is sent", () => {
    const s = { ...initialState(NOW), xp: 95 };
    const r = applyEvent(s, { type: "visit" }, NOW);
    assert.ok(r.notes.some((n) => n.kind === "level" && /level 2: Learner/.test(n.text)));
  });
});

// ---------------------------------------------------------------- persistence

describe("loadState", () => {
  test("null, empty and garbage start a fresh game", () => {
    for (const raw of [null, "", "not json{", "null", "42", "[]", '"text"']) {
      const s = loadState(raw, NOW);
      assert.deepEqual(s, initialState(NOW), `raw=${raw}`);
    }
  });

  test("wrong version or bad cash starts a fresh game", () => {
    const good = initialState(1);
    for (const bad of [
      { ...good, version: 2 },
      { ...good, version: undefined },
      { ...good, cash: "1000" },
      { ...good, cash: null },
      { ...good, holdings: undefined },
    ]) {
      assert.deepEqual(loadState(JSON.stringify(bad), NOW), initialState(NOW));
    }
  });

  test("valid JSON round-trips", () => {
    let s = trade(initialState(NOW), "TCS", "buy", 3, 3500).state;
    s = order(s, { symbol: "TCS", side: "sell", kind: "stop", qty: 3, price: 3000 }, 3500).state;
    const loaded = loadState(JSON.stringify(s), NOW + 999);
    assert.deepEqual(loaded, s);
  });

  test("missing nested fields are filled with defaults", () => {
    const partial = { version: 1, cash: 5000, holdings: {}, stats: { chartsViewed: 7 } };
    const s = loadState(JSON.stringify(partial), NOW);
    assert.equal(s.cash, 5000);
    assert.equal(s.stats.chartsViewed, 7);
    assert.equal(s.stats.limitPlaced, 0);
    assert.deepEqual(s.pending, []);
    assert.deepEqual(s.tutorial, { step: 0, done: false, dismissed: false });
    assert.deepEqual(s.benchmark, { niftyStart: null, startedAt: null });
    assert.equal(s.nextId, 1);
  });

  test("holdings: null does not slip through", () => {
    const bad = { ...initialState(1), holdings: null };
    const s = loadState(JSON.stringify(bad), NOW);
    assert.ok(s.holdings && typeof s.holdings === "object");
    assert.doesNotThrow(() => applyEvent(s, { type: "visit" }, NOW));
  });

  test("pending/fills: null do not slip through", () => {
    const bad = { ...initialState(1), pending: null, fills: null };
    const s = loadState(JSON.stringify(bad), NOW);
    assert.ok(Array.isArray(s.pending));
    assert.ok(Array.isArray(s.fills));
    assert.doesNotThrow(() => applyEvent(s, { type: "visit" }, NOW));
  });
});

// ---------------------------------------------------------------- benchmark

describe("applyMarket", () => {
  test("sets the Nifty starting point only once", () => {
    const s = initialState(NOW);
    const none = applyMarket(s, {}, null, NOW);
    assert.equal(none.state.benchmark.niftyStart, null);

    const first = applyMarket(s, {}, quote("NIFTY 50", 24_000), NOW);
    assert.deepEqual(first.state.benchmark, { niftyStart: 24_000, startedAt: NOW });

    const second = applyMarket(first.state, {}, quote("NIFTY 50", 25_000), NOW + 86_400_000);
    assert.deepEqual(second.state.benchmark, { niftyStart: 24_000, startedAt: NOW });
  });

  test("awards Up 10% when the portfolio reaches ₹11 lakh", () => {
    const bought = trade(initialState(NOW), "ITC", "buy", 1000, 400).state; // ₹4,00,400 spent
    const quotes = { ITC: quote("ITC", 520) }; // holdings ₹5,20,000 -> total ₹11,19,600
    const r = applyMarket(bought, quotes, quote("NIFTY 50", 24_000), NOW);
    assert.ok(r.state.badges.ten_percent);
    const again = applyMarket(r.state, quotes, quote("NIFTY 50", 24_000), NOW + 1);
    assert.equal(again.notes.filter((n) => n.kind === "badge").length, 0);
  });

  test("Beat the Nifty needs 7 days, half the money in stocks and a lead over the index", () => {
    const DAY = 86_400_000;
    // ₹6,00,600 in ITC: 60% of the portfolio in stocks.
    let s = trade(initialState(NOW), "ITC", "buy", 1500, 400).state;
    s = applyMarket(s, { ITC: quote("ITC", 400) }, quote("NIFTY 50", 24_000), NOW).state;
    const ahead = { ITC: quote("ITC", 440) };
    for (const days of [1, 2, 6.9]) {
      const early = applyMarket(s, ahead, quote("NIFTY 50", 24_000), NOW + days * DAY);
      assert.equal(early.state.badges.beat_nifty, undefined, `${days} days is too soon`);
    }
    const week = applyMarket(s, ahead, quote("NIFTY 50", 24_000), NOW + 7 * DAY);
    assert.ok(week.state.badges.beat_nifty);
    // Behind the index: no badge.
    const behind = applyMarket(s, ahead, quote("NIFTY 50", 30_000), NOW + 8 * DAY);
    assert.equal(behind.state.badges.beat_nifty, undefined);
  });

  test("Beat the Nifty is not earned by sitting mostly in cash while the index falls", () => {
    const DAY = 86_400_000;
    let s = trade(initialState(NOW), "ITC", "buy", 1, 100).state;     // one share, nearly all cash
    s = applyMarket(s, { ITC: quote("ITC", 100) }, quote("NIFTY 50", 24_000), NOW).state;
    const r = applyMarket(s, { ITC: quote("ITC", 100) }, quote("NIFTY 50", 20_000), NOW + 30 * DAY);
    assert.equal(r.state.badges.beat_nifty, undefined);
  });

  test("Beat the Nifty counts game age from creation, not only from the benchmark start", () => {
    const DAY = 86_400_000;
    let s = trade(initialState(NOW), "ITC", "buy", 1500, 400).state;
    s = applyMarket(s, { ITC: quote("ITC", 400) }, quote("NIFTY 50", 24_000), NOW).state;
    const young = { ...s, createdAt: NOW + 3 * DAY };
    assert.equal(applyMarket(young, { ITC: quote("ITC", 440) }, quote("NIFTY 50", 24_000), NOW + 8 * DAY).state.badges.beat_nifty, undefined);
  });
});

// ---------------------------------------------------------------- risk layer

describe("lessons and badges lists", () => {
  test("9 lessons, matching LESSON_IDS in order, with measuring-risk after risk-and-stop-loss", () => {
    assert.equal(LESSON_IDS.length, 9);
    assert.deepEqual(LESSONS.map((l) => l.id), [...LESSON_IDS]);
    const i = LESSON_IDS.indexOf("risk-and-stop-loss");
    assert.equal(LESSON_IDS[i + 1], "measuring-risk");
    const l = LESSONS.find((x) => x.id === "measuring-risk")!;
    assert.equal(l.quiz.length, 4);
    for (const q of l.quiz) assert.ok(q.answer >= 0 && q.answer < q.options.length && q.explain.length > 0);
    assert.deepEqual(l.tryIt, { text: "Open your risk report in the Portfolio tab.", tab: "portfolio" });
  });

  test("18 badges, the two risk badges last", () => {
    assert.equal(BADGES.length, 18);
    assert.deepEqual(BADGES.slice(-2).map((b) => [b.id, b.xp]), [["risk_aware", 40], ["steady_hand", 80]]);
  });
});

describe("risk_reviewed", () => {
  test("counts every review, gives +20 XP only the first time, and awards Risk Aware once", () => {
    const riskAware = BADGES.find((b) => b.id === "risk_aware")!;
    const a = applyEvent(initialState(NOW), { type: "risk_reviewed", score: 42 }, NOW);
    assert.equal(a.state.stats.riskReviews, 1);
    assert.ok(a.notes.some((n) => n.kind === "xp" && n.text === `+${RISK_REVIEW_XP} XP · Checked your risk`));
    assert.equal(a.state.badges.risk_aware, NOW);
    assert.equal(a.state.xp, RISK_REVIEW_XP + riskAware.xp);

    const b = applyEvent(a.state, { type: "risk_reviewed", score: 10 }, NOW + 1);
    assert.equal(b.state.stats.riskReviews, 2);
    assert.equal(b.state.xp, a.state.xp);
    assert.equal(b.notes.length, 0);
    assert.equal(b.state.badges.risk_aware, NOW);
  });

  test("a fresh game has riskReviews 0 and no Risk Aware badge", () => {
    const s = initialState(NOW);
    assert.equal(s.stats.riskReviews, 0);
    assert.equal(applyEvent(s, { type: "chart_viewed", symbol: "TCS" }, NOW).state.badges.risk_aware, undefined);
  });
});

describe("steady_hand", () => {
  const doneLesson: GameEvent = { type: "lesson_done", id: "measuring-risk", score: 4, total: 4 };

  function threeStocks() {
    let s = trade(initialState(NOW), "TCS", "buy", 10, 3000).state;   // ₹30,000
    s = trade(s, "ITC", "buy", 75, 400).state;                       // ₹30,000
    s = trade(s, "HDFCBANK", "buy", 20, 1500).state;                 // ₹30,000
    return s;
  }

  test("earned with the lesson done and 3 balanced holdings", () => {
    const s = threeStocks();
    assert.equal(s.badges.steady_hand, undefined, "not before the lesson");
    const r = applyEvent(s, doneLesson, NOW);
    assert.ok(r.state.badges.steady_hand);
    const name = BADGES.find((b) => b.id === "steady_hand")!.name;
    assert.equal(name, "Balanced Builder");
    assert.ok(r.notes.some((n) => n.text.includes(name)));
  });

  test("not earned with fewer than 3 holdings", () => {
    let s = trade(initialState(NOW), "TCS", "buy", 10, 3000).state;
    s = trade(s, "ITC", "buy", 75, 400).state;
    assert.equal(applyEvent(s, doneLesson, NOW).state.badges.steady_hand, undefined);
  });

  test("not earned when one holding is above 40% at cost", () => {
    let s = threeStocks();
    s = trade(s, "TCS", "buy", 10, 3000).state;                      // TCS now ₹60,000 of ₹1,20,000
    assert.ok(maxHoldingWeight(s) > 0.4);
    assert.equal(applyEvent(s, doneLesson, NOW).state.badges.steady_hand, undefined);
  });

  test("applyMarket weighs by live price: a rally can block it, a fall can allow it", () => {
    const s = applyEvent(threeStocks(), { type: "lesson_done", id: "measuring-risk", score: 1, total: 4 }, NOW).state;
    assert.ok(s.badges.steady_hand, "balanced at cost");
    // Start again without the badge to test live weights.
    const fresh = { ...s, badges: { ...s.badges } };
    delete fresh.badges.steady_hand;
    const rally = { TCS: quote("TCS", 9000), ITC: quote("ITC", 400), HDFCBANK: quote("HDFCBANK", 1500) }; // TCS 90k of 150k = 60%
    assert.equal(applyMarket(fresh, rally, null, NOW).state.badges.steady_hand, undefined);

    let heavy = trade(threeStocks(), "TCS", "buy", 10, 3000).state;  // 50% at cost
    heavy = applyEvent(heavy, doneLesson, NOW).state;
    assert.equal(heavy.badges.steady_hand, undefined);
    const fall = { TCS: quote("TCS", 1500), ITC: quote("ITC", 400), HDFCBANK: quote("HDFCBANK", 1500) }; // TCS 30k of 90k = 33%
    assert.ok(applyMarket(heavy, fall, null, NOW).state.badges.steady_hand);
  });

  test("maxHoldingWeight is 0 with no holdings and exactly 0.4 counts", () => {
    assert.equal(maxHoldingWeight(initialState(NOW)), 0);
    let s = trade(initialState(NOW), "TCS", "buy", 10, 4000).state;   // ₹40,000
    s = trade(s, "ITC", "buy", 75, 400).state;                       // ₹30,000
    s = trade(s, "HDFCBANK", "buy", 20, 1500).state;                 // ₹30,000
    assert.ok(Math.abs(maxHoldingWeight(s) - 0.4) < 1e-12);
    assert.ok(applyEvent(s, doneLesson, NOW).state.badges.steady_hand);
  });
});

describe("loadState: riskReviews", () => {
  test("old saves without riskReviews get 0 and keep their other stats", () => {
    const old = { ...initialState(1), stats: { limitPlaced: 2, stopPlaced: 1, amoPlaced: 0, chartsViewed: 5, coachUsed: 0, tradeXpDate: "", tradeXpCount: 0 } };
    const s = loadState(JSON.stringify(old), NOW);
    assert.equal(s.stats.riskReviews, 0);
    assert.equal(s.stats.chartsViewed, 5);
    const r = applyEvent(s, { type: "risk_reviewed", score: 5 }, NOW);
    assert.equal(r.state.stats.riskReviews, 1);
    assert.ok(r.notes.some((n) => n.text.endsWith("Checked your risk")));
  });

  test("a non-number riskReviews is reset to 0", () => {
    for (const bad of ["3", null, true, {}, []]) {
      const raw = { ...initialState(1), stats: { ...initialState(1).stats, riskReviews: bad } };
      assert.equal(loadState(JSON.stringify(raw), NOW).stats.riskReviews, 0, JSON.stringify(bad));
    }
    const ok = { ...initialState(1), stats: { ...initialState(1).stats, riskReviews: 4 } };
    assert.equal(loadState(JSON.stringify(ok), NOW).stats.riskReviews, 4);
  });
});

// ---------------------------------------------------------------- fix round F1

describe("F1: tutorial flow", () => {
  test("step 2 text asks for a familiar company without naming picks", () => {
    assert.equal(TUTORIAL_STEPS[1].body, "Open the Market tab and tap a company whose products or services you know. Any stock works for practice.");
  });

  test("a first trade moves the tutorial to step 3 even from step 0", () => {
    const s = trade(initialState(NOW), "TCS", "buy", 1, 3500).state;
    assert.equal(s.tutorial.step, 3);
    assert.equal(s.tutorial.done, false);
  });

  test("a waiting order (order_placed) does not advance the tutorial", () => {
    let s = applyAll(initialState(NOW), [{ type: "tutorial_start" }, { type: "stock_selected", symbol: "TCS" }]).state;
    const r = order(s, { symbol: "TCS", side: "buy", kind: "limit", qty: 1, price: 3000 }, 3500);
    assert.ok(r.pending);
    s = applyAll(r.state, r.events).state;
    assert.equal(s.tutorial.step, 2);
  });

  test("tutorial_start with existing fills jumps to step 3", () => {
    const traded = { ...trade(initialState(NOW), "TCS", "buy", 1, 3500).state, tutorial: { step: 0, done: false, dismissed: true } };
    const s = applyEvent(traded, { type: "tutorial_start" }, NOW).state;
    assert.equal(s.tutorial.step, 3);
    assert.equal(s.tutorial.dismissed, false);
  });

  test("portfolio_opened completes the tutorial only once there is a fill", () => {
    const noFills: GameState = { ...initialState(NOW), tutorial: { step: 3, done: false, dismissed: false } };
    const a = applyEvent(noFills, { type: "portfolio_opened" }, NOW);
    assert.equal(a.state.tutorial.done, false);
    assert.equal(a.state.tutorial.step, 3);
    assert.equal(a.state.xp, 0);
    const withFill = { ...noFills, fills: [fakeFill("TCS")] };
    const b = applyEvent(withFill, { type: "portfolio_opened" }, NOW);
    assert.equal(b.state.tutorial.done, true);
  });

  test("tutorial_dismiss sets dismissed; tutorial_start clears it", () => {
    const a = applyEvent(initialState(NOW), { type: "tutorial_dismiss" }, NOW);
    assert.equal(a.state.tutorial.dismissed, true);
    assert.equal(a.state.tutorial.step, 0);
    const again = applyEvent(a.state, { type: "tutorial_dismiss" }, NOW);
    assert.equal(again.state, a.state, "repeat dismiss changes nothing");
    const b = applyEvent(a.state, { type: "tutorial_start" }, NOW);
    assert.equal(b.state.tutorial.dismissed, false);
    assert.equal(b.state.tutorial.step, 1);
    // A finished tutorial can be un-hidden but stays finished.
    const finished: GameState = { ...initialState(NOW), tutorial: { step: 4, done: true, dismissed: true } };
    assert.deepEqual(applyEvent(finished, { type: "tutorial_start" }, NOW).state.tutorial, { step: 4, done: true, dismissed: false });
  });
});

describe("F1: Patient Buyer needs a waiting limit order", () => {
  test("a limit order that fills at once does not earn it", () => {
    const r = trade(initialState(NOW), "TCS", "buy", 1, 3500);
    const lim = order(r.state, { symbol: "TCS", side: "buy", kind: "limit", qty: 1, price: 3600 }, 3500);
    assert.ok(lim.fill);
    assert.equal(lim.fill.waited, undefined);
    const s = applyAll(lim.state, lim.events).state;
    assert.equal(s.badges.limit_pro, undefined);
  });

  test("a limit order filled by processPending sets waited and earns it", () => {
    const lim = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "limit", qty: 1, price: 3400 }, 3500);
    const p = processPending(lim.state, { TCS: quote("TCS", 3390) }, true, NOW);
    assert.equal(p.state.fills[0].waited, true);
    const s = applyAll(p.state, p.events).state;
    assert.ok(s.badges.limit_pro);
  });

  test("a waiting market order (AMO) sets waited but is not a limit order", () => {
    const amo = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "market", qty: 1 }, 3500, { open: false });
    const p = processPending(amo.state, { TCS: quote("TCS", 3500) }, true, NOW);
    assert.equal(p.state.fills[0].waited, true);
    assert.equal(applyAll(p.state, p.events).state.badges.limit_pro, undefined);
  });
});

describe("F1: trade XP", () => {
  test("the daily cap is 3 trades", () => {
    assert.equal(DAILY_TRADE_XP_CAP, 3);
  });

  test("selling shares bought the same IST day gives no trade XP and does not use the cap", () => {
    const bought = trade(initialState(NOW), "TCS", "buy", 10, 3500).state;
    const sold = trade(bought, "TCS", "sell", 5, 3510, NOW + 60_000);
    assert.ok(!sold.notes.some((n) => /XP · Sold TCS/.test(n.text)));
    assert.equal(sold.state.stats.tradeXpCount, 1);
    // Next IST day the same shares earn XP when sold.
    const tomorrow = ist(2026, 12, 22, 10);
    const r = trade(sold.state, "TCS", "sell", 5, 3520, tomorrow);
    assert.ok(r.notes.some((n) => /^\+15 XP · Sold TCS/.test(n.text)));
  });

  test("selling one stock is not blocked by buying another stock that day", () => {
    const old = trade(initialState(NOW), "TCS", "buy", 10, 3500).state;
    const tomorrow = ist(2026, 12, 22, 10);
    const s = trade(old, "ITC", "buy", 10, 400, tomorrow).state;
    const r = trade(s, "TCS", "sell", 5, 3520, tomorrow + 60_000);
    assert.ok(r.notes.some((n) => /^\+15 XP · Sold TCS/.test(n.text)));
  });
});

describe("F1: lesson mission", () => {
  test("Finish a lesson needs a score above 0", () => {
    const date = dateWithMission("lesson");
    const now = Date.parse(date + "T06:00:00Z");
    const zero = applyEvent(initialState(now), { type: "lesson_done", id: "what-is-a-share", score: 0, total: 3 }, now);
    assert.ok(!zero.state.missions.done.includes("lesson"));
    const one = applyEvent(zero.state, { type: "lesson_done", id: "what-is-a-share", score: 1, total: 3 }, now);
    assert.ok(one.state.missions.done.includes("lesson"));
  });
});

describe("F1: P&L adds up", () => {
  test("realized + unrealized equals total P&L after buys at different prices and partial sells", () => {
    let s = initialState(NOW);
    const steps: [string, "buy" | "sell", number, number][] = [
      ["ITC", "buy", 50_000, 9.0], ["ITC", "buy", 50_000, 9.01], ["TCS", "buy", 7, 3511.35],
      ["ITC", "sell", 33_333, 9.05], ["TCS", "buy", 3, 3488.8], ["TCS", "sell", 4, 3600.05], ["ITC", "sell", 66_667, 8.95],
    ];
    for (const [sym, side, qty, px] of steps) {
      const r = order(s, { symbol: sym, side, kind: "market", qty }, px);
      assert.equal(r.ok, true, r.error);
      s = r.state;
      const quotes = { ITC: quote("ITC", 9.02), TCS: quote("TCS", 3550.5) };
      const sum = portfolioSummary(s, quotes);
      const pnl = sum.total - START_CASH;
      assert.ok(Math.abs(s.realizedTotal + sum.unrealized - pnl) < 1, `gap after ${sym} ${side}: ${s.realizedTotal + sum.unrealized - pnl}`);
    }
    assert.equal(s.holdings.ITC, undefined);
  });
});

describe("F1: reserved cash and stale prices", () => {
  test("a waiting market buy still reserves cash at its placed price when no quote is loaded", () => {
    const amo = order(initialState(NOW), { symbol: "ITC", side: "buy", kind: "market", qty: 100 }, 400, { open: false });
    assert.equal(amo.pending?.refPrice, 400);
    assert.equal(reservedCash(amo.state, {}), 40_040);
    // A live quote wins over the placed price.
    assert.equal(reservedCash(amo.state, { ITC: quote("ITC", 500) }), 50_050);
    // So a second order with no quotes can't spend that cash.
    const big = placeOrder(amo.state, { symbol: "INFY", side: "buy", kind: "limit", qty: 640, price: 1500 },
      { quote: undefined, quotes: {}, marketOpen: false, practiceFill: false, now: NOW });
    assert.equal(big.ok, false);
  });

  test("processPending does not fill on a stale quote", () => {
    const lim = order(initialState(NOW), { symbol: "TCS", side: "buy", kind: "limit", qty: 1, price: 3400 }, 3500);
    const stale = processPending(lim.state, { TCS: quote("TCS", 3000, { stale: true }) }, true, NOW);
    assert.equal(stale.state.pending.length, 1);
    assert.deepEqual(stale.events, []);
    const fresh = processPending(lim.state, { TCS: quote("TCS", 3000, { stale: false }) }, true, NOW);
    assert.equal(fresh.state.pending.length, 0);
  });
});

describe("F1: loadState keeps only valid entries", () => {
  test("drops bad holdings, pending orders and fills, and never throws", () => {
    const good = trade(initialState(NOW), "TCS", "buy", 3, 3500).state;
    const goodPending = order(good, { symbol: "TCS", side: "sell", kind: "stop", qty: 3, price: 3000 }, 3500).pending!;
    const raw = {
      ...good,
      holdings: {
        ...good.holdings,
        NOTASTOCK: { qty: 1, avg: 10, firstBought: 1 },
        constructor: { qty: 1, avg: 10, firstBought: 1 },
        __proto__x: 1,
        ITC: { qty: 0, avg: 10, firstBought: 1 },
        INFY: { qty: 5, avg: -1, firstBought: 1 },
        HDFCBANK: { qty: "5", avg: 10, firstBought: 1 },
        RELIANCE: null,
      },
      pending: [goodPending, null, 5, { ...goodPending, id: 7 }, { ...goodPending, side: "hold" }, { ...goodPending, qty: Number.NaN }, { ...goodPending, kind: "magic" }],
      fills: [...good.fills, "x", { ...good.fills[0], price: "1" }, { ...good.fills[0], side: 3 }, { ...good.fills[0], symbol: null }],
    };
    const s = loadState(JSON.stringify(raw), NOW);
    assert.deepEqual(Object.keys(s.holdings), ["TCS"]);
    assert.deepEqual(s.pending, [goodPending]);
    assert.deepEqual(s.fills, good.fills);
  });

  test("bad streak, missions, tutorial and stats fall back to defaults", () => {
    const base = initialState(1);
    const s = loadState(JSON.stringify({
      ...base,
      streak: { last: 5, count: "3" },
      missions: { date: 20261221, done: ["buy"] },
      tutorial: { step: "2", done: "yes", dismissed: 1 },
      stats: { ...base.stats, limitPlaced: "9", tradeXpDate: 4 },
      badges: { first_trade: "today", scholar: 5 },
      lessonsDone: { a: { at: 1, score: 2, total: 3 }, b: { score: "x" } },
    }), NOW);
    assert.deepEqual(s.streak, { last: "", count: 0 });
    assert.deepEqual(s.missions, { date: "2026-12-21", done: [] });
    assert.deepEqual(s.tutorial, { step: 0, done: false, dismissed: false });
    assert.equal(s.stats.limitPlaced, 0);
    assert.equal(s.stats.tradeXpDate, "");
    assert.deepEqual(s.badges, { scholar: 5 });
    assert.deepEqual(Object.keys(s.lessonsDone), ["a"]);
    assert.doesNotThrow(() => applyEvent(s, { type: "visit" }, NOW));
  });

  test("odd JSON never throws", () => {
    for (const raw of ['{"version":1,"cash":1,"holdings":{"TCS":5}}', '{"version":1,"cash":1,"holdings":{},"pending":{}}',
      '{"version":1,"cash":1,"holdings":{},"missions":{"date":"x","done":[1,"buy"]}}']) {
      assert.doesNotThrow(() => loadState(raw, NOW));
    }
    assert.deepEqual(loadState('{"version":1,"cash":1,"holdings":{},"missions":{"date":"x","done":[1,"buy"]}}', NOW).missions, { date: "x", done: ["buy"] });
  });
});

describe("F1: visit is safe to repeat", () => {
  test("a repeated visit on the same day returns the same state object", () => {
    const a = applyEvent(initialState(NOW), { type: "visit" }, NOW).state;
    const b = applyEvent(a, { type: "visit" }, NOW + 15_000);
    assert.equal(b.state, a);
    assert.deepEqual(b.notes, []);
  });

  test("a visit after IST midnight in an open tab keeps the streak going", () => {
    let s = applyEvent(initialState(NOW), { type: "visit" }, ist(2026, 12, 21, 23, 59)).state;
    for (let i = 0; i < 5; i++) s = applyEvent(s, { type: "visit" }, ist(2026, 12, 21, 23, 59) + i * 1000).state;
    s = applyEvent(s, { type: "visit" }, ist(2026, 12, 22, 0, 0)).state;
    assert.deepEqual(s.streak, { last: "2026-12-22", count: 2 });
  });
});

describe("F1: badge text and levels", () => {
  const byId = (id: string) => BADGES.find((b) => b.id === id)!;
  test("badge copy and XP", () => {
    assert.equal(byId("planner").desc, "Queue an order for the next market open (untick Practice fill)");
    assert.equal(byId("profit_taker").desc, "Sell shares for a profit");
    assert.equal(byId("steady_hand").name, "Balanced Builder");
    assert.equal(byId("ten_percent").xp, 60);
  });

  test("level thresholds", () => {
    assert.deepEqual(LEVELS.map((l) => l.xp), [0, 100, 250, 450, 700, 1000, 1500, 2200, 3200, 4500]);
    assert.equal(levelFor(1499).level, 6);
    assert.equal(levelFor(4500).level, 10);
  });
});
