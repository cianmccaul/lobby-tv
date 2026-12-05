import { NextResponse } from "next/server";
import { publicFeed } from "@/core/content";
import { readRoom } from "@/lib/rooms";
import { currentWeather } from "@/lib/weather";
import { fail, noStore, storeOr503 } from "@/lib/http";

/** GET: what the TV shows: the whitelisted feed (core/content.ts publicFeed), never the room's raw content. */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = storeOr503();
  if ("response" in s) return s.response;
  try {
    const room = await readRoom(s.store, (await params).id);
    const weather = room.content.slides.some((x) => x.id === "welcome" && x.on) ? await currentWeather() : null;
    return NextResponse.json(publicFeed({ content: room.content, version: room.version, now: new Date(), weather }), { headers: noStore });
  } catch (err) {
    return fail(err);
  }
}
