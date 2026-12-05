import Link from "next/link";
import "./landing.css";
import { BackToPortfolio, BrightsideMark, LobbyWordmark } from "@/components/Brand";
import { LoopPreview } from "@/components/landing/LoopPreview";
import { PRODUCT } from "@/core/brand";

/** What Lobby is, a looping preview, and the way into the demo. */
export default function Home() {
  return (
    <>
      <BackToPortfolio />
      <header className="l-head">
        <LobbyWordmark />
      </header>
      <main className="landing">
        <section className="l-hero">
          <div className="l-hero-text">
            <p className="l-eyebrow">A waiting-room TV, run from your phone</p>
            <h1>Lobby puts your practice on the waiting-room TV, and the remote in your pocket.</h1>
            <p className="l-lead">
              A slideshow made for the TV in your waiting room: a welcome with the time and weather, your next free appointments with a booking QR code, your
              reviews and your pictures. Scan a code and your phone becomes the remote. It keeps going when the Wi-Fi drops, with quiet background radio.
            </p>
            <div className="l-ctas">
              <Link className="btn btn-primary l-big" href="/tv" target="_blank" rel="noopener">
                Open the TV
              </Link>
              <Link className="btn btn-secondary l-big" href="/remote">
                Open the remote on your phone
              </Link>
            </div>
            <p className="l-small">Free demo. No sign-up. Each visitor gets their own room, closed after 2 hours with nobody using it.</p>
          </div>
          <LoopPreview />
        </section>

        <section className="l-steps" aria-labelledby="steps-h">
          <h2 id="steps-h">Try it in three steps</h2>
          <ol>
            <li>
              <span className="l-num" aria-hidden="true">1</span>
              <div>
                <h3>Open the TV</h3>
                <p>On a laptop, or the browser on a real TV. Press Start (or OK on the TV&apos;s remote). It shows a QR code and a 6-letter code.</p>
              </div>
            </li>
            <li>
              <span className="l-num" aria-hidden="true">2</span>
              <div>
                <h3>Scan it with your phone</h3>
                <p>Point your phone&apos;s camera at the QR code. Or open the remote on your phone and type the code.</p>
              </div>
            </li>
            <li>
              <span className="l-num" aria-hidden="true">3</span>
              <div>
                <h3>Run the screen</h3>
                <p>Tap Next, a slide, Pause or Radio on. The TV follows within a second. Edit the slides, hours and radio from the admin page.</p>
              </div>
            </li>
          </ol>
        </section>

        <section className="l-features" aria-labelledby="feat-h">
          <h2 id="feat-h">What&apos;s in it</h2>
          <ul>
            <li>
              <h3>Your phone is the remote</h3>
              <p>See what&apos;s on now, go back or forward, pause, or tap any slide to show it. It holds there until you press Play, or for 15 minutes.</p>
            </li>
            <li>
              <h3>Keeps running offline</h3>
              <p>The TV keeps its own copy of the page, the slides, the pictures and the music. Weather and next-free times drop out after 2 hours without Wi-Fi.</p>
            </li>
            <li>
              <h3>Background radio</h3>
              <p>Lobby FM, a made-up station of royalty-free tracks, plays quietly under the slides. Off until you switch it on. It reconnects by itself.</p>
            </li>
            <li>
              <h3>Made for a TV</h3>
              <p>Big type, safe margins for TVs that crop the edges, slow crossfades, the TV remote&apos;s ◀ ▶ and OK keys. Blank outside opening hours if you like.</p>
            </li>
            <li>
              <h3>Nothing private on screen</h3>
              <p>The TV reads a feed built from a whitelist. A test fails if anything else ever reaches the screen.</p>
            </li>
            <li>
              <h3>No accounts</h3>
              <p>Rooms are random and short-lived, and rate-limited, so every visitor&apos;s demo is their own.</p>
            </li>
          </ul>
        </section>

        <section className="l-story">
          <BrightsideMark size={56} tone="dark" />
          <div>
            <h2>Spun out of a waiting-room TV I built for a real clinic</h2>
            <p>
              The clinic&apos;s reception TV ran a slideshow all day, so I made it a product: the same rules, written fresh, with a made-up dental practice, Brightside
              Dental, as the demo customer. Its name, logo, reviews and figures are all invented.
            </p>
          </div>
        </section>
      </main>
      <footer className="l-foot">
        <p>
          Built by <a href={PRODUCT.portfolioUrl}>{PRODUCT.author}</a> · Next.js, TypeScript, Upstash Redis, Vercel · <Link href="/credits">Photo and music credits</Link>
        </p>
      </footer>
    </>
  );
}
