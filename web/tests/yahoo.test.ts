import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import { HOST_TIMEOUT_MS, quoteFromChart, yahooProvider } from "../lib/market/yahoo.ts";

type Chart = Parameters<typeof quoteFromChart>[0];

// Shaped like a real /v8/finance/chart/TCS.NS?range=1d&interval=5m result.
function fixture(): Chart {
  const t0 = 1_797_824_700; // 21 Dec 2026, 09:15 IST, in seconds
  return {
    meta: {
      regularMarketPrice: 3512.456,
      chartPreviousClose: 3480,
      previousClose: 3470,
      regularMarketDayHigh: 3520.1,
      regularMarketDayLow: 3478.25,
      fiftyTwoWeekHigh: 4592.25,
      fiftyTwoWeekLow: 3056.05,
      regularMarketVolume: 1_234_567,
      regularMarketTime: t0 + 1500,
    },
    timestamp: [t0, t0 + 300, t0 + 600, t0 + 900, t0 + 1200],
    indicators: { quote: [{ close: [3481.2, null, 3490.5, null, 3512.4] }] },
  };
}

describe("quoteFromChart", () => {
  test("computes price, change, changePct and a spark without nulls", () => {
    const q = quoteFromChart(fixture());
    assert.ok(q);
    assert.equal(q.price, 3512.46);
    assert.equal(q.prevClose, 3480);
    assert.equal(q.change, 32.46);
    assert.equal(q.changePct, 0.93);
    assert.deepEqual(q.spark, [3481.2, 3490.5, 3512.4]);
    assert.ok(q.spark.every((n) => Number.isFinite(n)));
    assert.equal(q.dayHigh, 3520.1);
    assert.equal(q.dayLow, 3478.25);
    assert.equal(q.high52, 4592.25);
    assert.equal(q.low52, 3056.05);
    assert.equal(q.volume, 1_234_567);
    assert.equal(q.time, (fixture().meta!.regularMarketTime as number) * 1000);
  });

  test("a falling stock has a negative change", () => {
    const f = fixture();
    f.meta!.regularMarketPrice = 3410;
    const q = quoteFromChart(f)!;
    assert.equal(q.change, -70);
    assert.equal(q.changePct, -2.01);
  });

  test("prefers chartPreviousClose, falls back to previousClose", () => {
    const f = fixture();
    delete f.meta!.chartPreviousClose;
    const q = quoteFromChart(f)!;
    assert.equal(q.prevClose, 3470);
    assert.equal(q.change, 42.46);
  });

  test("falls back to the last close when regularMarketPrice is missing", () => {
    const f = fixture();
    delete f.meta!.regularMarketPrice;
    const q = quoteFromChart(f)!;
    assert.equal(q.price, 3512.4);
  });

  test("optional fields become null when missing", () => {
    const q = quoteFromChart({ meta: { regularMarketPrice: 100, chartPreviousClose: 90 } })!;
    assert.equal(q.dayHigh, null);
    assert.equal(q.dayLow, null);
    assert.equal(q.high52, null);
    assert.equal(q.low52, null);
    assert.equal(q.volume, null);
    assert.deepEqual(q.spark, []);
    assert.equal(q.time, 0); // unknown, never "now"
  });

  test("a close at the end of the closes array with no timestamp is ignored", () => {
    const f = fixture();
    f.indicators!.quote![0].close!.push(9999);
    assert.deepEqual(quoteFromChart(f)!.spark, [3481.2, 3490.5, 3512.4]);
  });

  test("returns null when the price is missing everywhere", () => {
    const f = fixture();
    delete f.meta!.regularMarketPrice;
    f.indicators = { quote: [{ close: [null, null] }] };
    assert.equal(quoteFromChart(f), null);
    assert.equal(quoteFromChart({}), null);
  });

  test("returns null when the previous close is missing", () => {
    const f = fixture();
    delete f.meta!.chartPreviousClose;
    delete f.meta!.previousClose;
    assert.equal(quoteFromChart(f), null);
  });

  test("returns null when the previous close is 0 or negative", () => {
    for (const prev of [0, -5]) {
      const f = fixture();
      f.meta!.chartPreviousClose = prev;
      assert.equal(quoteFromChart(f), null, `prev=${prev}`);
    }
  });

  test("ignores non-finite meta values", () => {
    const f = fixture();
    f.meta!.regularMarketPrice = Number.NaN;
    f.meta!.regularMarketDayHigh = Number.POSITIVE_INFINITY;
    const q = quoteFromChart(f)!;
    assert.equal(q.price, 3512.4);
    assert.equal(q.dayHigh, null);
  });
});

describe("quoteFromChart: volume and time fixes", () => {
  test("zero volume (the index, quiet feeds) becomes null", () => {
    const f = fixture();
    f.meta!.regularMarketVolume = 0;
    assert.equal(quoteFromChart(f)!.volume, null);
  });

  test("missing regularMarketTime falls back to the last bar's time", () => {
    const f = fixture();
    delete f.meta!.regularMarketTime;
    // last finite close is at t0 + 1200 s
    assert.equal(quoteFromChart(f)!.time, (1_797_824_700 + 1200) * 1000);
  });

  test("no trade time and no bars: time is 0, not Date.now()", () => {
    const q = quoteFromChart({ meta: { regularMarketPrice: 100, chartPreviousClose: 90 } })!;
    assert.equal(q.time, 0);
  });
});

describe("yahoo fetch", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  const ok = () => Response.json({ chart: { result: [fixture()] } });

  test("a 429 from the first host doesn't try the second", async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      urls.push(String(url));
      return new Response("slow down", { status: 429 });
    }) as typeof fetch;
    assert.equal(await yahooProvider.quote("TCS.NS"), null);
    assert.equal(urls.length, 1);
  });

  test("other errors fall through to the second host", async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      urls.push(String(url));
      return urls.length === 1 ? new Response("oops", { status: 500 }) : ok();
    }) as typeof fetch;
    const q = await yahooProvider.quote("TCS.NS");
    assert.equal(q?.price, 3512.46);
    assert.equal(urls.length, 2);
    assert.match(urls[0], /query1/);
    assert.match(urls[1], /query2/);
  });

  test("each host gets a 3 s timeout", async () => {
    assert.equal(HOST_TIMEOUT_MS, 3_000);
    let signal: AbortSignal | undefined;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return ok();
    }) as typeof fetch;
    await yahooProvider.quote("TCS.NS");
    assert.ok(signal, "fetch got an abort signal");
  });
});
