// AI coach chat. Calls OpenRouter's free models from the server, so the key
// never reaches the browser. Falls back across a short list of models.
import { NextResponse } from "next/server";
import { MAX_BODY, RateLimiter, buildChat, checkRequestHeaders, clientKey, parseBody, pickModels } from "./guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 20_000;
const NO_STORE = { "Cache-Control": "no-store" };

// Simple per-instance limiter. Serverless instances don't share it, which is fine for a soft limit.
const limiter = new RateLimiter();

/** Reads the body as text, stopping early once it passes `max` bytes. */
async function readCapped(req: Request, max: number): Promise<string | "too_large" | null> {
  if (!req.body) return null;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        return "too_large";
      }
      chunks.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
  } catch {
    return null;
  }
}

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function POST(req: Request) {
  const check = checkRequestHeaders(req.headers);
  if (!check.ok) return fail(check.status, check.error);

  const raw = await readCapped(req, MAX_BODY);
  if (raw === "too_large") return fail(413, "too_large");
  if (!raw) return fail(400, "bad_request");
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return fail(400, "bad_request"); }
  const input = parseBody(json);
  if (!input) return fail(400, "bad_request");

  if (limiter.limited(clientKey(req.headers), Date.now())) return fail(429, "rate_limited");

  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return fail(503, "not_configured");

  const list = pickModels(process.env.COACH_MODELS);
  const chat = buildChat(input.messages, input.context);

  for (const model of list) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://github.com/Chanukya07/IntelStock",
          "X-Title": "IntelStock",
        },
        body: JSON.stringify({ model, messages: chat, max_tokens: 400, temperature: 0.4 }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (res.status === 429) { console.warn(`coach: ${model} rate limited; not trying other models`); break; }
      if (!res.ok) { console.warn(`coach: ${model} returned ${res.status}`); continue; }
      const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[]; model?: string };
      const content = data.choices?.[0]?.message?.content;
      const reply = typeof content === "string" ? content.trim() : "";
      if (!reply) { console.warn(`coach: ${model} gave an empty reply`); continue; }
      return NextResponse.json({ reply, model: data.model ?? model }, { headers: NO_STORE });
    } catch (e) {
      console.warn(`coach: ${model} failed (${e instanceof Error ? e.name : "error"})`);
    }
  }
  return fail(502, "busy");
}
