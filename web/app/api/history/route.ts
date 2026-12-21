import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";
import { INDEX, STOCK_BY_SYMBOL } from "@/lib/stocks";
import type { HistoryRange, HistoryResponse } from "@/lib/types";

export const dynamic = "force-dynamic";
const RANGES: HistoryRange[] = ["1d", "5d", "1mo", "6mo", "1y"];

export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
  const range = (url.searchParams.get("range") ?? "1d") as HistoryRange;
  if (!RANGES.includes(range)) return NextResponse.json({ error: "bad_range" }, { status: 400 });
  const providerSymbol = symbol === INDEX.symbol ? INDEX.yahoo : STOCK_BY_SYMBOL[symbol]?.yahoo;
  if (!providerSymbol) return NextResponse.json({ error: "unknown_symbol" }, { status: 404 });
  const h = await getProvider().history(providerSymbol, range);
  if (!h) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const body: HistoryResponse = { symbol, range, points: h.points, prevClose: h.prevClose };
  const maxAge = range === "1d" ? 60 : 900;
  return NextResponse.json(body, { headers: { "Cache-Control": `public, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 2}` } });
}
