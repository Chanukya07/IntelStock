import { NextResponse } from "next/server";
import { getDaily } from "@/lib/market/history";
import { INDEX, STOCK_BY_SYMBOL } from "@/lib/stocks";
import type { ReturnsResponse, Series } from "@/lib/types";

// About a year of daily closes for the risk report. GET /api/returns?symbols=TCS,INFY
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SYMBOLS = 20;

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const noStore = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("symbols") ?? "";
  const symbols = Array.from(
    new Set(raw.split(",").map((s) => safeDecode(s).trim().toUpperCase()).filter(Boolean)),
  );
  if (symbols.length === 0) return NextResponse.json({ error: "no_symbols" }, { status: 400, headers: noStore });
  if (symbols.length > MAX_SYMBOLS) return NextResponse.json({ error: "too_many_symbols", max: MAX_SYMBOLS }, { status: 400, headers: noStore });
  const unknown = symbols.filter((s) => !Object.prototype.hasOwnProperty.call(STOCK_BY_SYMBOL, s));
  if (unknown.length) return NextResponse.json({ error: "unknown_symbol", symbols: unknown }, { status: 400, headers: noStore });

  const [index, ...results] = await mapLimit([INDEX.yahoo, ...symbols.map((s) => STOCK_BY_SYMBOL[s].yahoo)], 8, getDaily);
  if (!index) return NextResponse.json({ error: "index_unavailable" }, { status: 503, headers: noStore });

  const series: Record<string, Series> = {};
  const missing: string[] = [];
  symbols.forEach((s, i) => {
    const r = results[i];
    if (r) series[s] = r; else missing.push(s);
  });
  const body: ReturnsResponse = { series, index, missing, fetchedAt: Date.now() };
  // A partial answer isn't kept in the CDN, so the missing symbols are retried next time.
  if (missing.length) return NextResponse.json(body, { headers: noStore });
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "CDN-Cache-Control": "max-age=3600, stale-while-revalidate=86400",
    },
  });
}
