import { NextResponse } from "next/server";
import { getQuotes } from "@/lib/market/quotes";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = url.searchParams.get("symbols");
  const symbols = raw ? raw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 60) : undefined;
  const data = await getQuotes(symbols);
  const status = Object.keys(data.quotes).length === 0 && !data.index ? 503 : 200;
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" },
  });
}
