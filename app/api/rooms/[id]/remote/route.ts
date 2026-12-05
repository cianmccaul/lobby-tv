import { NextResponse } from "next/server";
import { parseCommand } from "@/core/remote";
import { limitPoll, remotePoll, sendCommand } from "@/lib/rooms";
import { fail, noStore, readJson, storeOr503 } from "@/lib/http";

/**
 * GET ?wake=1&touch=1: what the TV is showing (asked every 0.7s while the remote is on screen). wake keeps the TV
 * asking quickly; touch (once a minute) keeps the room from expiring.
 * POST { action, slideId?, value? }: a press on the remote. Rate-limited per room.
 */
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  try {
    const id = (await params).id;
    const now = Date.now();
    limitPoll(`remote:${id}`, now);
    const q = new URL(req.url).searchParams;
    const r = await remotePoll(s.store, id, { wake: q.get("wake") === "1", touch: q.get("touch") === "1" });
    return NextResponse.json({ ...r, now }, { headers: noStore });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  const cmd = parseCommand(await readJson(req, 500));
  if (!cmd) return NextResponse.json({ error: "That's not a remote command." }, { status: 400, headers: noStore });
  try {
    const now = Date.now();
    const c = await sendCommand(s.store, (await params).id, cmd, now);
    return NextResponse.json({ seq: c.seq, now }, { headers: noStore });
  } catch (err) {
    return fail(err);
  }
}
