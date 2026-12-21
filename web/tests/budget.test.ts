import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  BUDGET_PRESETS, MAX_BUDGET, MIN_BUDGET, START_CASH,
  applyMarket, initialState, isUntouched, loadState, placeOrder, portfolioSummary, validBudget, withBudget,
} from "../lib/game.ts";
import { STOCKS, STOCK_BY_SYMBOL } from "../lib/stocks.ts";
import { ist, quote } from "./helpers.ts";

const NOW = ist(2026, 12, 21, 11, 0);

function buy(s: ReturnType<typeof initialState>, symbol: string, qty: number, px: number) {
  const q = quote(symbol, px);
  const r = placeOrder(s, { symbol, side: "buy", kind: "market", qty }, {
    quote: q, quotes: { [symbol]: q }, marketOpen: true, practiceFill: false, now: NOW,
  });
  assert.ok(r.ok, r.error);
  return r.state;
}

describe("starting budget", () => {
  test("accepts whole rupees within the limits", () => {
    assert.equal(validBudget(MIN_BUDGET), MIN_BUDGET);
    assert.equal(validBudget(MAX_BUDGET), MAX_BUDGET);
    assert.equal(validBudget(250_000.4), 250_000);
    assert.equal(validBudget(MIN_BUDGET - 1), null);
    assert.equal(validBudget(MAX_BUDGET + 1), null);
    assert.equal(validBudget(Number.NaN), null);
    assert.equal(validBudget("100000"), null);
    for (const p of BUDGET_PRESETS) assert.equal(validBudget(p), p);
  });

  test("a new game starts with the chosen budget, or ₹10 lakh by default", () => {
    assert.equal(initialState(NOW).startCash, START_CASH);
    const s = initialState(NOW, 50_000);
    assert.equal(s.startCash, 50_000);
    assert.equal(s.cash, 50_000);
    assert.equal(initialState(NOW, 5).startCash, START_CASH); // invalid falls back
  });

  test("old saves without a budget load as ₹10 lakh games", () => {
    const old = { ...initialState(NOW) } as Record<string, unknown>;
    delete old.startCash;
    const s = loadState(JSON.stringify(old), NOW);
    assert.equal(s.startCash, START_CASH);
    const custom = loadState(JSON.stringify(initialState(NOW, 75_000)), NOW);
    assert.equal(custom.startCash, 75_000);
    assert.equal(custom.cash, 75_000);
  });

  test("the budget can change freely until the first order", () => {
    const s = initialState(NOW);
    assert.ok(isUntouched(s));
    const changed = withBudget({ ...s, xp: 40 }, 1_00_00_000);
    assert.ok(changed);
    assert.equal(changed!.startCash, 10_000_000);
    assert.equal(changed!.cash, 10_000_000);
    assert.equal(changed!.xp, 40); // progress kept
    assert.equal(withBudget(s, 10), null);

    const traded = buy(s, "TCS", 1, 3500);
    assert.ok(!isUntouched(traded));
    assert.equal(withBudget(traded, 50_000), null);
  });

  test("returns and the Up 10% badge are measured against the chosen budget", () => {
    let s = buy(initialState(NOW, 100_000), "ITC", 100, 400); // ₹40,040 spent
    const sum = portfolioSummary(s, { ITC: quote("ITC", 520) }); // 59,960 + 52,000
    assert.equal(sum.total, 111_960);
    assert.equal(sum.returnPct, 11.96);
    s = applyMarket(s, { ITC: quote("ITC", 520) }, quote("NIFTY 50", 24_000), NOW).state;
    assert.ok(s.badges.ten_percent);
  });
});

describe("stock list", () => {
  test("has 100+ stocks with unique NSE symbols and Yahoo symbols", () => {
    assert.ok(STOCKS.length >= 100);
    assert.equal(new Set(STOCKS.map((s) => s.symbol)).size, STOCKS.length);
    for (const s of STOCKS) {
      assert.equal(s.yahoo, `${s.symbol}.NS`);
      assert.ok(s.name && s.blurb && s.sector, s.symbol);
      assert.equal(STOCK_BY_SYMBOL[s.symbol], s);
    }
  });
});
