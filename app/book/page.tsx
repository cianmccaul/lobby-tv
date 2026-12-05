import type { Metadata } from "next";
import Link from "next/link";
import { BackToPortfolio, BrightsideMark } from "@/components/Brand";

/** Where the TV's "Scan to book" QR lands: Brightside Dental is made up, so it says so. */
export const metadata: Metadata = { title: "Book · Brightside Dental (demo)", robots: { index: false, follow: false } };

export default function Book() {
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "88px 20px 40px", display: "grid", gap: 16 }}>
      <BackToPortfolio />
      <BrightsideMark size={64} tone="dark" title="Brightside Dental" />
      <h1 style={{ fontSize: 30 }}>This is where you&apos;d book</h1>
      <p className="muted">
        Brightside Dental is a made-up practice for Lobby&apos;s demo, so there&apos;s nothing to book. A real practice points the TV&apos;s QR code at its own booking page.
      </p>
      <p>
        <Link className="btn btn-primary" href="/">
          See how Lobby works
        </Link>
      </p>
    </main>
  );
}
