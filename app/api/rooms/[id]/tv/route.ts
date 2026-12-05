import { NextResponse } from "next/server";
import { parseTvState } from "@/core/remote";
import { limitPoll, tvPoll } from "@/lib/rooms";
import { fail, noStore, storeOr503 } from "@/lib/http";

/**
 * GET ?at=<slide>&paused=0|1&blank=0|1&radio=…&vol=…&track=…: the TV says what it's showing and gets the content
 * version, the remote's latest presses and whether the remote is open (then it asks again in 0.5s, else 2–15s).
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  try {
    const id = (await params).id;
    const now = Date.now();
    limitPoll(`tv:${id}`, now);
    const r = await tvPoll(s.store, id, parseTvState(new URL(req.url).searchParams, now));
    return NextResponse.json({ ...r, now }, { headers: noStore });
  } catch (err) {
    return fail(err);
  }
}
