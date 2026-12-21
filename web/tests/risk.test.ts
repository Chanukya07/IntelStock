// Every expected value here is worked out by hand (or from numpy / normal tables),
// never copied from the functions' own output.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  TRADING_DAYS, Z95,
  alignSeries, annualizedVolatility, beta, buildRiskReport, concentration, historicalVaR, inverseNormal,
  maxDrawdown, mean, parametricVaR, quantile, riskLevel, riskScore, simpleReturns, stdev, stressTest,
  type Position, type Series,
} from "../lib/risk.ts";
import { seriesFromChart } from "../lib/market/yahoo.ts";

const close = (a: number, b: number, eps = 1e-9, msg?: string) =>
  assert.ok(Math.abs(a - b) <= eps, msg ?? `expected ${b}, got ${a}`);

/** "2026-01-01" + n days, as YYYY-MM-DD. */
function day(n: number): string {
  return new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
}

/** A series starting at `start` that follows the given daily returns exactly. */
function seriesFrom(returns: number[], start = 100, firstDay = 0): Series {
  const closes = [start];
  for (const r of returns) closes.push(closes[closes.length - 1] * (1 + r));
  return { dates: closes.map((_, i) => day(firstDay + i)), closes };
}

/** n market returns alternating +a, -a (starting with +a). */
const alternating = (n: number, a: number) => Array.from({ length: n }, (_, i) => (i % 2 === 0 ? a : -a));

describe("basic statistics", () => {
  test("simpleReturns uses c_t / c_(t-1) - 1 and skips bad closes", () => {
    const r = simpleReturns([100, 110, 99]);
    close(r[0], 0.1);
    close(r[1], -0.1);
    const r2 = simpleReturns([100, Number.NaN, 0, -5, Infinity, 110]);
    assert.equal(r2.length, 1);
    close(r2[0], 0.1);
    assert.deepEqual(simpleReturns([]), []);
    assert.deepEqual(simpleReturns([100]), []);
  });

  test("mean and sample stdev", () => {
    // mean 5; squared deviations 9+1+1+1+0+0+4+16 = 32; sample variance 32/7.
    const xs = [2, 4, 4, 4, 5, 5, 7, 9];
    assert.equal(mean(xs), 5);
    close(stdev(xs), 2.138089935299395);
    assert.equal(mean([]), 0);
    assert.equal(stdev([]), 0);
    assert.equal(stdev([3]), 0);
  });

  test("quantile matches numpy's default (type 7)", () => {
    // sorted: [1,1,2,3,4,5,6,9]; numpy.quantile(x, [0, .25, .5, .9, 1]) = [1, 1.75, 3.5, 6.9, 9]
    const xs = [3, 1, 4, 1, 5, 9, 2, 6];
    close(quantile(xs, 0), 1);
    close(quantile(xs, 0.25), 1.75);
    close(quantile(xs, 0.5), 3.5);
    close(quantile(xs, 0.9), 6.9);
    close(quantile(xs, 1), 9);
    assert.deepEqual(xs, [3, 1, 4, 1, 5, 9, 2, 6], "input is not sorted in place");
    close(quantile([7], 0.3), 7);
  });

  test("annualized volatility is daily stdev times sqrt(252)", () => {
    // [0.01, -0.01]: mean 0, sample variance 0.0002, stdev 0.0141421356...
    close(annualizedVolatility([0.01, -0.01]), 0.01414213562373095 * 15.874507866387544);
    assert.equal(TRADING_DAYS, 252);
  });

  test("inverse normal agrees with standard tables", () => {
    close(inverseNormal(0.5), 0, 1e-9);
    close(inverseNormal(0.95), Z95, 1e-8);
    close(inverseNormal(0.975), 1.959963984540054, 1e-8);
    close(inverseNormal(0.99), 2.3263478740408408, 1e-8);
    close(inverseNormal(0.01), -2.3263478740408408, 1e-8);
  });
});

describe("Value at Risk", () => {
  test("historical VaR at 95% on 20 known returns", () => {
    // n = 20, h = 19 * 0.05 = 0.95: q = -0.05 + 0.95 * (-0.04 + 0.05) = -0.0405, so VaR = 4.05%.
    const rs = [-0.05, -0.04, -0.03, -0.02, -0.01, ...Array(15).fill(0.01)];
    close(historicalVaR(rs), 0.0405);
    // 99%: h = 0.19, q = -0.05 + 0.19 * 0.01 = -0.0481
    close(historicalVaR(rs, 0.99), 0.0481);
  });

  test("historical VaR is 0 when every day was a gain, or with no data", () => {
    assert.equal(historicalVaR([0.01, 0.02, 0.03]), 0);
    assert.equal(historicalVaR([]), 0);
  });

  test("parametric VaR of constant returns has no spread", () => {
    assert.equal(parametricVaR(Array(30).fill(0.001)), 0); // mean gain, zero stdev: clamp at 0
    close(parametricVaR(Array(30).fill(-0.002)), 0.002); // a steady 0.2% loss
  });

  test("parametric VaR = z * stdev - mean", () => {
    // [0.01, -0.01]: mean 0, stdev 0.0141421356; 1.6448536 * 0.0141421356 = 0.0232617...
    close(parametricVaR([0.01, -0.01]), 0.023261743);
    // 99%: 2.3263478740 * 0.0141421356 = 0.0328995271
    close(parametricVaR([0.01, -0.01], 0.99), 0.0328995271, 1e-9);
    // mean 0.002, stdev of [0.012, -0.008] = 0.0141421356: 0.0232617 - 0.002
    close(parametricVaR([0.012, -0.008]), 0.021261743, 1e-8);
    assert.equal(parametricVaR([]), 0);
  });
});

describe("max drawdown", () => {
  test("[100,120,90,130,65] falls 50% from 130", () => {
    assert.deepEqual(maxDrawdown([100, 120, 90, 130, 65]), { depth: 0.5, peakIndex: 3, troughIndex: 4 });
  });
  test("earlier, deeper fall wins", () => {
    assert.deepEqual(maxDrawdown([100, 120, 90, 110, 115]), { depth: 0.25, peakIndex: 1, troughIndex: 2 });
  });
  test("a rising path has no drawdown", () => {
    assert.equal(maxDrawdown([1, 2, 3, 4]).depth, 0);
    assert.equal(maxDrawdown([]).depth, 0);
  });
});

describe("beta", () => {
  // 30 market returns with some variety.
  const m = Array.from({ length: 30 }, (_, i) => 0.01 * Math.sin(i) + 0.002 * ((i % 3) - 1));
  test("a stock that moves 2x the market has beta 2", () => {
    close(beta(m.map((x) => 2 * x), m)!, 2);
    close(beta(m.map((x) => 2 * x + 0.001), m)!, 2); // a constant drift doesn't change beta
    close(beta(m.map((x) => -0.5 * x), m)!, -0.5);
    close(beta(m, m)!, 1);
  });
  test("null with fewer than 20 pairs or a flat market", () => {
    assert.equal(beta(m.slice(0, 19), m.slice(0, 19)), null);
    assert.equal(beta(m, Array(30).fill(0.001)), null);
  });
});

describe("alignSeries", () => {
  test("keeps only dates every series and the index share", () => {
    const a: Series = { dates: ["2026-01-01", "2026-01-02", "2026-01-03"], closes: [10, 11, 12] };
    const b: Series = { dates: ["2026-01-02", "2026-01-03", "2026-01-04"], closes: [20, 21, 22] };
    const idx: Series = { dates: ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"], closes: [1, 2, 3, 4] };
    const r = alignSeries({ A: a, B: b }, idx);
    assert.deepEqual(r.dates, ["2026-01-02", "2026-01-03"]);
    assert.deepEqual(r.closes, { A: [11, 12], B: [20, 21] });
    assert.deepEqual(r.index, [2, 3]);
  });
  test("a date with a bad close counts as missing", () => {
    const a: Series = { dates: ["2026-01-01", "2026-01-02"], closes: [10, Number.NaN] };
    const idx: Series = { dates: ["2026-01-01", "2026-01-02"], closes: [1, 2] };
    assert.deepEqual(alignSeries({ A: a }, idx).dates, ["2026-01-01"]);
  });
});

describe("concentration", () => {
  test("4 equal positions: HHI 0.25, effective N 4", () => {
    const ps: Position[] = ["A", "B", "C", "D"].map((s) => ({ symbol: s, sector: "IT", value: 2500 }));
    const c = concentration(ps);
    close(c.hhi, 0.25);
    close(c.effectiveN, 4);
    assert.equal(c.sectors.length, 1);
    close(c.topSector!.weight, 1);
  });
  test("60/30/10 split", () => {
    const c = concentration([
      { symbol: "B", sector: "Banking", value: 300 },
      { symbol: "A", sector: "IT", value: 600 },
      { symbol: "C", sector: "IT", value: 100 },
    ]);
    assert.deepEqual(c.weights.map((w) => w.symbol), ["A", "B", "C"]);
    close(c.weights.reduce((s, w) => s + w.weight, 0), 1);
    close(c.hhi, 0.46); // .36 + .09 + .01
    close(c.effectiveN, 1 / 0.46);
    assert.equal(c.top!.symbol, "A");
    assert.equal(c.topSector!.sector, "IT");
    close(c.topSector!.weight, 0.7);
  });
  test("no positions", () => {
    const c = concentration([]);
    assert.equal(c.effectiveN, 0);
    assert.equal(c.top, null);
    assert.equal(c.topSector, null);
  });
});

describe("stress test", () => {
  const ps: Position[] = [
    { symbol: "A", sector: "IT", value: 100_000 },
    { symbol: "B", sector: "FMCG", value: 50_000 },
  ];
  test("beta 1.2 plus an unknown beta (counted as 1) in a 10% fall", () => {
    // 100,000 * 1.2 * 0.10 + 50,000 * 1 * 0.10 = 12,000 + 5,000
    const r = stressTest(ps, { A: 1.2, B: null }, 0.1, 50_000);
    close(r.loss, 17_000, 1e-6);
    close(r.pctOfInvested, 17_000 / 150_000);
    close(r.pctOfTotal, 0.085);
    assert.equal(r.drop, 0.1);
  });
  test("negative betas offset, and the total never goes below 0", () => {
    const both = stressTest([ps[0], { symbol: "G", sector: "Metals", value: 100_000 }], { A: 1.2, G: -0.5 }, 0.1, 0);
    close(both.loss, 7_000, 1e-6); // 12,000 - 5,000
    assert.equal(stressTest([ps[0]], { A: -2 }, 0.1, 0).loss, 0);
  });
});

describe("yahoo daily series", () => {
  test("IST dates, drops bad closes, keeps the last close per day, sorted", () => {
    const t = 1_797_824_700; // 21 Dec 2026, 09:15 IST
    const D = 86_400;
    const r = seriesFromChart({
      meta: {},
      timestamp: [t - 2 * D, t - D, t - 2 * D + 3600, t, t + 5 * 3600, t + D, t + 2 * D, t - 2 * D - 7.75 * 3600],
      indicators: { quote: [{ close: [100, null, 101, 103, 104, 0, -1, 99] }] },
    });
    // The last bar is 20:00 UTC on 18 Dec = 01:30 IST on 19 Dec: same IST day as the 09:15 and 10:15 bars,
    // but earlier, so 10:15's 101 wins. 20 Dec is null; 22 and 23 Dec are 0 and -1.
    assert.deepEqual(r.dates, ["2026-12-19", "2026-12-21"]);
    assert.deepEqual(r.closes, [101, 104]);
  });
  test("an empty chart gives an empty series", () => {
    assert.deepEqual(seriesFromChart({}), { dates: [], closes: [] });
  });
});

describe("risk score", () => {
  const base = { volatility: 0.2, topWeight: 0.3, beta: 1, maxDrawdown: 0.1, investedShare: 1 };
  test("hand-checked score", () => {
    // 40*0.2/0.45 + 30*0.1/0.6 + 15*0.2/0.8 + 15*0.1/0.4 = 17.78 + 5 + 3.75 + 3.75 = 30.28 -> 30
    assert.equal(riskScore(base), 30);
    // unknown beta counts 7.5: 17.78 + 5 + 7.5 + 3.75 = 34.03 -> 34
    assert.equal(riskScore({ ...base, beta: null }), 34);
    // half in cash: 30.28 / 2 = 15.14 -> 15
    assert.equal(riskScore({ ...base, investedShare: 0.5 }), 15);
    // everything maxed
    assert.equal(riskScore({ volatility: 1, topWeight: 1, beta: 3, maxDrawdown: 0.9, investedShare: 1 }), 100);
  });
  test("never falls as volatility or top weight rises", () => {
    let prev = -1;
    for (let v = 0; v <= 0.8; v += 0.01) {
      const s = riskScore({ ...base, volatility: v });
      assert.ok(s >= prev, `vol ${v}`);
      prev = s;
    }
    prev = -1;
    for (let w = 0; w <= 1; w += 0.01) {
      const s = riskScore({ ...base, topWeight: w });
      assert.ok(s >= prev, `weight ${w}`);
      prev = s;
    }
  });
  test("levels", () => {
    assert.equal(riskLevel(0), "Low");
    assert.equal(riskLevel(24), "Low");
    assert.equal(riskLevel(25), "Moderate");
    assert.equal(riskLevel(49), "Moderate");
    assert.equal(riskLevel(50), "High");
    assert.equal(riskLevel(74), "High");
    assert.equal(riskLevel(75), "Very high");
  });
});

describe("buildRiskReport", () => {
  // Market alternates +1% / -1% for 100 days. A moves 2x the market, B 1x.
  const m = alternating(100, 0.01);
  const index = seriesFrom(m, 20_000);
  const series = { A: seriesFrom(m.map((x) => 2 * x), 500), B: seriesFrom(m, 1500) };
  const positions: Position[] = [
    { symbol: "A", sector: "IT", value: 60_000 },
    { symbol: "B", sector: "Banking", value: 40_000 },
  ];

  test("full report on synthetic series", () => {
    const r = buildRiskReport({ positions, cash: 100_000, series, index });
    assert.equal(r.investedValue, 100_000);
    assert.equal(r.totalValue, 200_000);
    assert.equal(r.investedShare, 0.5);
    assert.equal(r.days, 100);
    assert.equal(r.insufficientData, false);
    // Portfolio return = 0.6 * 2m + 0.4 * m = 1.6m = +/-1.6%, 50 of each.
    close(r.betas.A!, 2, 1e-9);
    close(r.betas.B!, 1, 1e-9);
    close(r.beta!, 1.6, 1e-9);
    // 5% quantile: h = 99 * 0.05 = 4.95, inside the fifty -1.6% days.
    close(r.var95.historical, 0.016, 1e-12);
    close(r.var95.historicalRupees, 1_600, 1e-6);
    // sample stdev of +/-0.016 over 100 days = 0.016 * sqrt(100/99)
    const sd = 0.016 * Math.sqrt(100 / 99);
    close(r.var95.parametric, 1.6448536269514722 * sd, 1e-12);
    close(r.var95.parametricRupees, 100_000 * 1.6448536269514722 * sd, 1e-6);
    close(r.volatility, sd * Math.sqrt(252), 1e-12);
    // Path: up 1.6% first, then each pair multiplies by 1.016 * 0.984 < 1. Peak 1.016 on day 1, trough at the end.
    close(r.maxDrawdown, 1 - Math.pow(1.016 * 0.984, 50) / 1.016, 1e-12);
    // 10% fall: 60,000 * 2 * 0.1 + 40,000 * 1 * 0.1 = 16,000 = 8% of 200,000
    assert.deepEqual(r.stress.map((s) => s.drop), [0.05, 0.1, 0.2]);
    close(r.stress[1].loss, 16_000, 1e-6);
    close(r.stress[1].pctOfTotal, 0.08);
    close(r.stress[2].loss, 32_000, 1e-6);
    // Score: vol 0.25527 -> 40 * 0.56727 = 22.69; top 60% -> 30 * 0.6667 = 20; beta 1.6 -> 15;
    // mdd 0.02827 -> 15 * 0.0707 = 1.06. raw 58.75, times 0.5 invested = 29.4 -> 29.
    assert.equal(r.score, 29);
    assert.equal(r.level, "Moderate");
    close(r.concentration.top!.weight, 0.6);
    assert.ok(r.explanations.some((e) => e.includes("On about 19 out of 20 trading days, you'd lose less than ₹1,600")));
    assert.ok(r.explanations.some((e) => e.includes("₹16,000")));
    assert.ok(r.warnings.some((w) => w.includes("40%")), "one-stock warning");
    assert.ok(r.warnings.some((w) => w.includes("only 2 stocks")), "few stocks warning");
    assert.ok(!r.warnings.some((w) => w.includes("are in IT")), "IT is exactly 60%, not above");
    assert.ok(!r.warnings.some((w) => w.includes("history")));
  });

  test("rupees use Indian digit grouping", () => {
    const big = positions.map((p) => ({ ...p, value: p.value * 100 })); // ₹1 crore invested
    const r = buildRiskReport({ positions: big, cash: 0, series, index });
    // VaR 1.6% of 1,00,00,000 = 1,60,000
    assert.ok(r.explanations.some((e) => e.includes("₹1,60,000")), r.explanations.join("\n"));
  });

  test("score never falls as the stocks get more volatile", () => {
    let prev = -1;
    for (const k of [0.25, 0.5, 1, 1.5, 2, 3]) {
      const mk = m.map((x) => k * x);
      const r = buildRiskReport({
        positions,
        cash: 0,
        series: { A: seriesFrom(mk.map((x) => 2 * x), 500), B: seriesFrom(mk, 1500) },
        index,
      });
      assert.ok(r.score >= prev, `k=${k}: ${r.score} < ${prev}`);
      prev = r.score;
    }
  });

  test("score never falls as the biggest holding grows", () => {
    let prev = -1;
    for (const a of [50_000, 60_000, 70_000, 80_000, 90_000]) {
      const r = buildRiskReport({
        positions: [
          { symbol: "A", sector: "IT", value: a },
          { symbol: "B", sector: "Banking", value: 100_000 - a },
        ],
        cash: 0,
        // same returns for both, so only the weights change
        series: { A: seriesFrom(m, 500), B: seriesFrom(m, 1500) },
        index,
      });
      assert.ok(r.score >= prev, `A=${a}`);
      prev = r.score;
    }
  });

  test("all-cash account", () => {
    const r = buildRiskReport({ positions: [], cash: 1_000_000, series: {}, index });
    assert.equal(r.score, 0);
    assert.equal(r.level, "Low");
    assert.equal(r.investedValue, 0);
    assert.equal(r.totalValue, 1_000_000);
    assert.equal(r.investedShare, 0);
    assert.equal(r.var95.historicalRupees, 0);
    assert.equal(r.beta, null);
    assert.equal(r.concentration.effectiveN, 0);
    assert.ok(r.stress.every((s) => s.loss === 0));
    assert.deepEqual(r.warnings, []);
    assert.equal(r.explanations.length, 1);
  });

  test("short history is flagged but still filled in", () => {
    const m30 = alternating(30, 0.01);
    const r = buildRiskReport({
      positions: [positions[1]],
      cash: 0,
      series: { B: seriesFrom(m30, 1500) },
      index: seriesFrom(m30, 20_000),
    });
    assert.equal(r.days, 30);
    assert.equal(r.insufficientData, true);
    close(r.beta!, 1, 1e-9);
    close(r.var95.historical, 0.01, 1e-12); // h = 29 * 0.05 = 1.45, still a -1% day
    assert.ok(r.warnings.some((w) => w.includes("rough")));
  });

  test("a stock without history is stood in for by NIFTY 50", () => {
    const r = buildRiskReport({
      positions: [positions[1], { symbol: "C", sector: "Pharma", value: 40_000 }],
      cash: 0,
      series: { B: series.B },
      index,
    });
    assert.equal(r.betas.C, null);
    close(r.beta!, 1, 1e-9); // B is the market, C stands in as the market
    assert.equal(r.days, 100);
    assert.ok(r.warnings.some((w) => w.includes("No price history for C")));
  });

  test("dates are inner-joined: extra stock days don't count", () => {
    const r = buildRiskReport({
      positions: [positions[1]],
      cash: 0,
      series: { B: seriesFrom([...m, 0.05, 0.05], 1500) }, // two extra days the index doesn't have
      index,
    });
    assert.equal(r.days, 100);
  });
});
