import type { Metadata, Viewport } from "next";
import "./tv.css";
import { TvApp } from "@/components/tv/TvApp";

/** The waiting-room TV. Open it on the TV's own browser (or any big screen) and leave it running. */
export const metadata: Metadata = { title: "Lobby TV · Brightside Dental", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#24112A" };

export default function Page() {
  return <TvApp />;
}
