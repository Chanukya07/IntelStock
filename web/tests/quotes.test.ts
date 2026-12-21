import { test, describe, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { clearQuoteCache, getQuotes, STALE_AFTER_MS, TTL_CLOSED_MS, TTL_SESSION_MS } from "../lib/market/quotes.ts";
import { clearHistoryCaches, getDaily, getHistory } from "../lib/market/history.ts";
import { ist } from "./helpers.ts";

// Fake Yahoo. mode: ok | fail (HTTP 429) | error (HTTP 500) | hang (until aborted).
let mode: "ok" | "fail" | "error" | "hang" = "ok";
let price = 100;
let calls: string[] = [];
const realFetch = globalThis.fetch;

function chart(p: number, t: number) {
  return {
    chart: {
      result: [{
        meta: { regularMarketPrice: p, chartPreviousClose: 90, regularMarketVolume: 1000, regularMarketTime: Math.floor(t / 1000) },
        timestamp: [Math.floor(t / 1000) - 86_400, Math.floor(t / 1000)],
        indicators: { quote: [{ close: [p - 1, p] }] },
      }],
    },
  };
}

function fakeFetch(url: string | URL | Request, init?: RequestInit): Promise<Response> {
  calls.push(String(url));
  if (mode === "fail") return Promise.resolve(new Response("rate limited", { status: 429 }));
  if (mode === "error") return Promise.resolve(new Response("oops", { status: 500 }));
  if (mode === "hang") {
    return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
  }
  const p = price;
  const t = Date.now() - 60_000;
  return new Promise((resolve) => setTimeout(() => resolve(Response.json(chart(p, t))), 10));
}

// Tue 22 Dec 2026, 11:00 IST: in session, so the fresh TTL is 15 s.
const SESSION = ist(2026, 12, 22, 11);
// Tue 22 Dec 2026, 20:00 IST: market closed, fresh TTL is 5 min.
const EVENING = ist(2026, 12, 22, 20);

const yahooCalls = (sym: string) => calls.filter((u) => u.includes(`/chart/${encodeURIComponent(sym)}?`)).length;

beforeEach(() => {
  clearQuoteCache();
  clearHistoryCaches();
  mode = "ok";
  price = 100;
  calls = [];
  globalThis.fetch = fakeFetch as typeof fetch;
  mock.timers.enable({ apis: ["Date"], now: SESSION });
});

afterEach(() => {
  mock.timers.reset();
  globalThis.fetch = realFetch;
});

describe("getQuotes cache", () => {
  test("fetches each symbol and the index once, with the index in the same batch", async () => {
    const r = await getQuotes(["TCS", "INFY"]);
    assert.equal(r.quotes.TCS.price, 100);
    assert.equal(r.quotes.INFY.price, 100);
    assert.equal(r.index?.price, 100);
    assert.deepEqual(r.missing, []);
    assert.equal(calls.length, 3);
    assert.equal(yahooCalls("^NSEI"), 1);
    assert.equal(r.market.open, true);
  });

  test("concurrent requests share one in-flight fetch per symbol", async () => {
    await Promise.all(Array.from({ length: 10 }, () => getQuotes(["TCS", "INFY"])));
    assert.equal(yahooCalls("TCS.NS"), 1);
    assert.equal(yahooCalls("INFY.NS"), 1);
    assert.equal(yahooCalls("^NSEI"), 1);
  });

  test("reuses a fresh quote within the session TTL, refetches after it", async () => {
    await getQuotes(["TCS"]);
    mock.timers.setTime(SESSION + TTL_SESSION_MS - 1_000);
    await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 1);
    price = 110;
    mock.timers.setTime(SESSION + TTL_SESSION_MS + 1_000);
    const r = await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 2);
    assert.equal(r.quotes.TCS.price, 110);
  });

  test("outside session hours the TTL is 5 minutes", async () => {
    mock.timers.setTime(EVENING);
    await getQuotes(["TCS"]);
    mock.timers.setTime(EVENING + TTL_CLOSED_MS - 1_000);
    await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 1);
    mock.timers.setTime(EVENING + TTL_CLOSED_MS + 1_000);
    await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 2);
  });
});

describe("getQuotes when Yahoo fails", () => {
  test("a cached quote under 2 minutes old is reused as normal", async () => {
    await getQuotes(["TCS"]);
    mode = "fail";
    mock.timers.setTime(SESSION + 20_000);
    const r = await getQuotes(["TCS"]);
    assert.equal(r.quotes.TCS.price, 100);
    assert.equal(r.quotes.TCS.stale, undefined);
    assert.deepEqual(r.missing, []);
  });

  test("an older cached quote comes back flagged stale and listed as missing", async () => {
    await getQuotes(["TCS", "INFY"]);
    mode = "fail";
    mock.timers.setTime(SESSION + STALE_AFTER_MS + 1_000);
    const r = await getQuotes(["TCS", "INFY"]);
    assert.equal(r.quotes.TCS.price, 100);
    assert.equal(r.quotes.TCS.stale, true);
    assert.equal(r.index?.stale, true);
    assert.deepEqual(r.missing.sort(), ["INFY", "TCS"]);
    // Nothing fresh: the market status doesn't guess from old trade times.
    assert.equal(r.market.open, true);
  });

  test("a symbol never fetched is missing, with no quote", async () => {
    mode = "fail";
    const r = await getQuotes(["TCS"]);
    assert.equal(r.quotes.TCS, undefined);
    assert.equal(r.index, null);
    assert.deepEqual(r.missing, ["TCS"]);
  });

  test("a 429 doesn't try the second host, and the failure is remembered for 60 s", async () => {
    mode = "fail";
    await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 1); // one host only
    mock.timers.setTime(SESSION + 30_000);
    await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 1); // still remembered
    mode = "ok";
    mock.timers.setTime(SESSION + 61_000);
    const r = await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 2);
    assert.equal(r.quotes.TCS.price, 100);
    assert.deepEqual(r.missing, []);
  });

  test("a 500 from the first host falls back to the second", async () => {
    mode = "error";
    await getQuotes(["TCS"]);
    assert.equal(yahooCalls("TCS.NS"), 2);
  });

  test("a hanging Yahoo still answers within about 8 s with what it has", { timeout: 20_000 }, async () => {
    await getQuotes(["TCS"]); // TCS cached; the rest never fetched
    mode = "hang";
    mock.timers.setTime(SESSION + 20_000);
    const started = performance.now();
    const r = await getQuotes(); // every stock
    const took = performance.now() - started;
    assert.ok(took < 9_500, `took ${Math.round(took)} ms`);
    assert.equal(r.quotes.TCS.price, 100); // last good price, under 2 minutes old
    assert.ok(r.missing.length > 20);
    assert.ok(!r.missing.includes("TCS"));
  });
});

describe("history and daily caches", () => {
  test("history: shared in-flight fetch and TTL reuse", async () => {
    const [a, b] = await Promise.all([getHistory("TCS.NS", "1d"), getHistory("TCS.NS", "1d")]);
    assert.ok(a && b);
    assert.equal(yahooCalls("TCS.NS"), 1);
    mock.timers.setTime(SESSION + 30_000);
    await getHistory("TCS.NS", "1d");
    assert.equal(yahooCalls("TCS.NS"), 1);
    mock.timers.setTime(SESSION + 61_000);
    await getHistory("TCS.NS", "1d");
    assert.equal(yahooCalls("TCS.NS"), 2);
  });

  test("history: keeps the last good copy when Yahoo fails", async () => {
    const first = await getHistory("TCS.NS", "1mo");
    mode = "fail";
    mock.timers.setTime(SESSION + 901_000);
    assert.deepEqual(await getHistory("TCS.NS", "1mo"), first);
  });

  test("daily: shared in-flight fetch, failures remembered", async () => {
    await Promise.all([getDaily("INFY.NS"), getDaily("INFY.NS"), getDaily("INFY.NS")]);
    assert.equal(yahooCalls("INFY.NS"), 1);
    mode = "fail";
    assert.equal(await getDaily("HCLTECH.NS"), null);
    assert.equal(await getDaily("HCLTECH.NS"), null);
    assert.equal(yahooCalls("HCLTECH.NS"), 1);
  });
});
