import { NextResponse } from "next/server";
import { getHistory, historyTtlSeconds } from "@/lib/market/history";
import { INDEX, STOCK_BY_SYMBOL } from "@/lib/stocks";
import type { HistoryRange, HistoryResponse } from "@/lib/types";

export const dynamic = "force-dynamic";
const RANGES: HistoryRange[] = ["1d", "5d", "1mo", "6mo", "1y"];
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
  const range = (url.searchParams.get("range") ?? "1d") as HistoryRange;
  if (!RANGES.includes(range)) return NextResponse.json({ error: "bad_range" }, { status: 400, headers: NO_STORE });
  const providerSymbol = symbol === INDEX.symbol
    ? INDEX.yahoo
    : Object.hasOwn(STOCK_BY_SYMBOL, symbol) ? STOCK_BY_SYMBOL[symbol].yahoo : undefined;
  if (!providerSymbol) return NextResponse.json({ error: "unknown_symbol" }, { status: 404, headers: NO_STORE });
  const h = await getHistory(providerSymbol, range);
  if (!h) return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  const body: HistoryResponse = { symbol, range, points: h.points, prevClose: h.prevClose };
  const maxAge = historyTtlSeconds(range); // 1d: 60 s, longer ranges: 900 s
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "CDN-Cache-Control": `max-age=${maxAge}, stale-while-revalidate=${maxAge * 2}`,
    },
  });
}
