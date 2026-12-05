import { NextResponse } from "next/server";
import { RoomError } from "./rooms.ts";
import { getStore } from "./upstash.ts";

/** Shared bits for the API routes. */
export const noStore = { "Cache-Control": "no-store" };

export function clientIp(req: Request): string {
  const f = req.headers.get("x-forwarded-for");
  return (f ? f.split(",")[0].trim() : req.headers.get("x-real-ip")) || "local";
}

/** The store, or a 503 saying the cross-device remote isn't set up here (rooms then live in the browser). */
export function storeOr503() {
  const store = getStore();
  if (!store) return { response: NextResponse.json({ error: "The phone remote isn't set up on this server. It works between tabs on one computer." }, { status: 503, headers: noStore }) };
  return { store };
}

export function fail(err: unknown) {
  if (err instanceof RoomError)
    return NextResponse.json({ error: err.message }, { status: err.status, headers: { ...noStore, ...(err.retryAfter ? { "Retry-After": String(err.retryAfter) } : {}) } });
  console.error("[lobby]", err);
  return NextResponse.json({ error: "Something went wrong. Try again in a minute." }, { status: 500, headers: noStore });
}

/** A JSON body no bigger than `max` bytes, or null. */
export async function readJson(req: Request, max = 32_000): Promise<unknown | null> {
  const text = await req.text().catch(() => "");
  if (!text || text.length > max) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
