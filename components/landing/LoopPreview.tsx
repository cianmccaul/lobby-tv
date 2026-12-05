"use client";

import { useEffect, useMemo, useState } from "react";
import { DEFAULT_CONTENT, normaliseContent, publicFeed } from "@/core/content";
import { Stage } from "@/components/tv/Stage";
import { useSlideshow } from "@/components/tv/useSlideshow";

/**
 * The landing page's looping preview of the TV: the demo's own slides, 4 seconds each. It can be paused (and starts
 * paused for anyone who prefers reduced motion).
 */
export function LoopPreview() {
  const [mounted, setMounted] = useState(false);
  const [origin, setOrigin] = useState("");
  const feed = useMemo(() => (mounted ? publicFeed({ content: normaliseContent(DEFAULT_CONTENT), version: 0, now: new Date(), weather: "9° · light rain" }) : null), [mounted]);
  const show = useSlideshow(feed, { running: true, secondsOverride: 4 });
  useEffect(() => {
    setMounted(true);
    setOrigin(location.origin);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) show.dispatch({ action: "pause" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <figure className="l-tv">
      <div className="l-bezel">
        {feed ? (
          <Stage feed={show.feed} index={show.index} turn={show.turn} reviewTurn={show.reviewTurn} paused={show.paused} seconds={show.seconds} bookUrl={origin ? `${origin}/book` : ""} label={`Preview of the waiting-room TV, showing: ${show.current?.title ?? ""}`} />
        ) : (
          <div className="l-tv-placeholder" />
        )}
      </div>
      <figcaption className="l-tv-cap">
        <span>Brightside Dental&apos;s waiting-room TV (a made-up practice)</span>
        <button className="btn btn-quiet l-tv-btn" onClick={() => show.dispatch({ action: show.paused ? "play" : "pause" })}>
          {show.paused ? "▶ Play preview" : "❚❚ Pause preview"}
        </button>
      </figcaption>
    </figure>
  );
}
