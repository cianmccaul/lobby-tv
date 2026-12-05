import type { Metadata } from "next";
import Link from "next/link";
import { BackToPortfolio } from "@/components/Brand";
import { PHOTOS } from "@/core/photos";
import { STATION, TRACKS } from "@/core/radio";

export const metadata: Metadata = { title: "Credits · Lobby" };

/** Every bundled photo and track, with its author, source and licence (also in CREDITS.md). */
export default function Credits() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "88px 20px 48px", display: "grid", gap: 20 }}>
      <BackToPortfolio />
      <h1 style={{ fontSize: 32 }}>Credits</h1>
      <p className="muted">
        Everything Lobby shows is free to reuse. Thank you to the photographers and musicians who gave their work away. Brightside Dental, its logo, reviews and figures are made up.
      </p>
      <section>
        <h2 style={{ fontSize: 22 }}>Photos (CC0 1.0, public domain dedication)</h2>
        <ul>
          {PHOTOS.map((p) => (
            <li key={p.id}>
              {p.title}: {p.by} ·{" "}
              <a href={p.source} rel="noopener">
                source
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 style={{ fontSize: 22 }}>Music for {STATION} (CC0 1.0)</h2>
        <ul>
          {TRACKS.map((t) => (
            <li key={t.src}>
              {t.title}: {t.artist}, via Freesound ·{" "}
              <a href={t.source} rel="noopener">
                source
              </a>
            </li>
          ))}
        </ul>
        <p className="muted">Lobby FM is a made-up station. Lobby never streams a real radio station.</p>
      </section>
      <section>
        <h2 style={{ fontSize: 22 }}>Software</h2>
        <p className="muted">Next.js, React, Upstash Redis, uqr (QR codes), Plus Jakarta Sans (SIL Open Font License), Open-Meteo (weather, CC BY 4.0).</p>
      </section>
      <p>
        <Link href="/">← Lobby</Link>
      </p>
    </main>
  );
}
