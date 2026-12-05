import { NextResponse } from "next/server";
import { getStore } from "@/lib/upstash";
import { noStore } from "@/lib/http";

/**
 * GET: whether the cross-device remote works here (Upstash Redis is set up), and the build the TV checks each minute
 * so it reloads itself only when a new version is deployed.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ shared: !!getStore(), build: process.env.LOBBY_BUILD ?? "dev" }, { headers: noStore });
}
