"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { renderSVG } from "uqr";
import "./stage.css";
import { BrightsideMark } from "@/components/Brand";
import { COLOURS, PRACTICE } from "@/core/brand";
import { isStale, type Feed, type FeedSlide } from "@/core/content";
import { greeting } from "@/core/hours";

/**
 * The TV picture: a fixed 1920×1080 stage scaled to fit its box (the whole screen on the TV, a card in the admin
 * page and on the landing page). Big type, safe margins of about 6% for TVs that crop their edges, slow crossfades
 * (cuts with reduced motion). Pictures are only loaded for the slide on screen and its neighbours.
 */
export type StageProps = {
  feed: Feed | null;
  index: number;
  /** Bumped on each slide change: restarts the progress bar. */
  turn: number;
  reviewTurn: number;
  paused: boolean;
  seconds: number;
  /** Where the booking QR points. */
  bookUrl: string;
  /** Draw the progress bar (hidden while paused: nothing on screen but the slide). */
  bar?: boolean;
  /** Extra layers drawn inside the stage, at stage scale (pairing card, start screen…). */
  children?: ReactNode;
  className?: string;
  /** "screen": letterboxed to the window (the TV); "box": fills its parent's width. */
  fit?: "screen" | "box";
  label?: string;
};

const TZ = PRACTICE.timeZone;
const mod = (n: number, m: number) => ((n % m) + m) % m;

function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function qrSvg(text: string, dark: string = COLOURS.plumDeep) {
  return renderSVG(text, { border: 0, blackColor: dark, whiteColor: "#FFFFFF" });
}

export function Stage({ feed, index, turn, reviewTurn, paused, seconds, bookUrl, bar = true, children, className = "", fit = "box", label }: StageProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const now = useNow(5000);
  const [qr, setQr] = useState("");
  useEffect(() => setQr(bookUrl ? qrSvg(bookUrl) : ""), [bookUrl]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fitIt = () => setScale(Math.min(box.clientWidth / 1920, box.clientHeight / 1080) || 0);
    fitIt();
    const ro = new ResizeObserver(fitIt);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  const slides = feed?.slides ?? [];
  const stale = feed ? isStale(feed, now.getTime()) : true;
  const near = (n: number) => slides.length > 0 && (n === index || n === mod(index + 1, slides.length) || n === mod(index - 1, slides.length));
  const review = feed && feed.reviews.length ? feed.reviews[reviewTurn % feed.reviews.length] : null;
  const bookLabel = bookUrl.replace(/^https?:\/\//, "");

  return (
    <div ref={boxRef} className={`stage-box fit-${fit} ${className}`} role={label ? "img" : undefined} aria-label={label}>
      <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})`, visibility: scale ? "visible" : "hidden" }} aria-hidden={label ? true : undefined}>
        {slides.map((s, n) => (
          <section key={s.id} className={`slide slide-${s.kind}${n === index ? " on" : ""}`} data-slide={s.id} aria-hidden={n !== index}>
            {s.kind === "photo" ? (
              // eslint-disable-next-line @next/next/no-img-element
              near(n) && s.img ? <img className="slide-photo" src={s.img} alt="" decoding="async" /> : null
            ) : (
              <Native slide={s} feed={feed!} now={now} stale={stale} qr={qr} bookLabel={bookLabel} review={review} />
            )}
          </section>
        ))}
        {bar && !paused && slides.length > 1 && <div key={`${turn}-${index}`} className="stage-bar" style={{ animationDuration: `${seconds}s` }} />}
        {children}
      </div>
    </div>
  );
}

function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <div className={`slide-logo${dark ? " dark" : ""}`}>
      <BrightsideMark size={64} tone={dark ? "dark" : "light"} />
      <span>{PRACTICE.name}</span>
    </div>
  );
}

function Native({ slide, feed, now, stale, qr, bookLabel, review }: { slide: FeedSlide; feed: Feed; now: Date; stale: boolean; qr: string; bookLabel: string; review: Feed["reviews"][number] | null }) {
  if (slide.kind === "welcome") {
    const weather = stale ? null : feed.welcome.weather;
    return (
      <div className="native">
        <div className="welcome-sun" />
        <div className="welcome-top">
          <BrightsideMark size={88} />
          <span>{PRACTICE.name}</span>
        </div>
        <div className="welcome-grid">
          <div>
            <p className="welcome-hello">Good {greeting(now)}, and welcome to</p>
            <h1 className="welcome-name">{PRACTICE.name}</h1>
            <p className="welcome-line">{feed.welcome.line}</p>
          </div>
          <div className="welcome-clock">
            <div className="clock">{now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</div>
            <div className="date">{now.toLocaleDateString("en-IE", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" })}</div>
            {weather && <div className="weather">Outside: {weather}</div>}
          </div>
        </div>
      </div>
    );
  }
  if (slide.kind === "next") {
    const rows = stale ? [] : feed.next;
    return (
      <div className="native next-grid">
        <div>
          <p className="eyebrow">Book your next visit</p>
          <h2 className="h2">{rows.length ? "Next free appointments" : "Book your next visit"}</h2>
          {rows.length > 0 ? (
            <div className="rows">
              {rows.map((r) => (
                <div className="row" key={r.label}>
                  <b>{r.label}</b>
                  <span>{r.when}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="lead">Scan the code, or ask us at reception.</p>
          )}
          <p className="next-foot">Or ask us at reception, we&apos;re happy to help.</p>
        </div>
        <div className="qr-card">
          <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} />
          <p>Scan to book</p>
          <small>{bookLabel}</small>
        </div>
        <Logo dark />
      </div>
    );
  }
  if (slide.kind === "numbers")
    return (
      <div className="native">
        <p className="eyebrow">{feed.award.line}</p>
        <h1 className="h1">{feed.award.title}</h1>
        <div className="figures">
          {feed.numbers.map((x) => (
            <div key={x.label}>
              <div className="figure">{x.value}</div>
              <div className="figure-label">{x.label}</div>
            </div>
          ))}
        </div>
        <Logo dark />
      </div>
    );
  return (
    <div className="native review-wrap">
      {review && (
        <>
          <div className="quote-mark">“</div>
          <div className="stars" aria-label={`${review.stars} stars`}>{"★".repeat(review.stars)}</div>
          <p className="quote">{review.quote}</p>
          <p className="who">
            {review.name} <span className="sample">Sample review</span>
          </p>
        </>
      )}
      <Logo dark />
    </div>
  );
}
