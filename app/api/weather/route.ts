import { NextResponse } from "next/server";
import { currentWeather } from "@/lib/weather";

/** GET: "9° · light rain" for the Welcome slide, or null. Cached by the CDN for 15 minutes. */
export const dynamic = "force-dynamic";

export async function GET() {
  const line = await currentWeather();
  return NextResponse.json({ line }, { headers: { "Cache-Control": line ? "public, s-maxage=900, stale-while-revalidate=900" : "no-store" } });
}
