import { NextResponse } from "next/server";
import { readRoom, saveContent } from "@/lib/rooms";
import { fail, noStore, readJson, storeOr503 } from "@/lib/http";

/**
 * GET: the room's slides and settings, for the admin page (?touch=1 keeps the room alive).
 * PUT { content }: save them; the TV picks the new version up between slides. Rate-limited per room.
 */
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  try {
    const touch = new URL(req.url).searchParams.get("touch") === "1";
    return NextResponse.json(await readRoom(s.store, (await params).id, { touch }), { headers: noStore });
  } catch (err) {
    return fail(err);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  const body = (await readJson(req)) as { content?: unknown } | null;
  if (!body || typeof body.content !== "object") return NextResponse.json({ error: "Send { content }." }, { status: 400, headers: noStore });
  try {
    return NextResponse.json(await saveContent(s.store, (await params).id, body.content, Date.now()), { headers: noStore });
  } catch (err) {
    return fail(err);
  }
}
