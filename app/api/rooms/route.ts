import { NextResponse } from "next/server";
import { createRoom } from "@/lib/rooms";
import { clientIp, fail, noStore, storeOr503 } from "@/lib/http";

/** POST: a new room for this visitor (the TV makes one when it opens). Rate-limited per visitor. */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  try {
    return NextResponse.json(await createRoom(s.store, clientIp(req), Date.now()), { status: 201, headers: noStore });
  } catch (err) {
    return fail(err);
  }
}
