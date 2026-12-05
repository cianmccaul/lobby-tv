import type { Metadata } from "next";
import { RemoteApp } from "@/components/remote/RemoteApp";

export const metadata: Metadata = { title: "Remote · Lobby", robots: { index: false, follow: false } };

export default function Page() {
  return <RemoteApp />;
}
