import { NextResponse } from "next/server";
import { getQuotes } from "@/lib/market/quotes";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const CACHEABLE = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "CDN-Cache-Control": "max-age=30, stale-while-revalidate=30",
};

export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = url.searchParams.get("symbols");
  const symbols = raw ? raw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 60) : undefined;
  const data = await getQuotes(symbols);
  const empty = Object.keys(data.quotes).length === 0 && !data.index;
  // Only a complete, fresh answer may sit in the CDN; partial or stale ones are retried next time.
  const complete = !empty && data.missing.length === 0 && data.index != null && !data.index.stale;
  return NextResponse.json(data, {
    status: empty ? 503 : 200,
    headers: complete ? CACHEABLE : NO_STORE,
  });
}
