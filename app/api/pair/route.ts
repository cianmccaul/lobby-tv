import { NextResponse } from "next/server";
import { findByCode } from "@/lib/rooms";
import { clientIp, fail, noStore, readJson, storeOr503 } from "@/lib/http";

/** POST { code }: the room behind a code typed on a phone. Rate-limited per visitor, so codes can't be guessed. */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  const body = (await readJson(req, 500)) as { code?: unknown } | null;
  try {
    return NextResponse.json({ id: await findByCode(s.store, body?.code, clientIp(req), Date.now()) }, { headers: noStore });
  } catch (err) {
    return fail(err);
  }
}
