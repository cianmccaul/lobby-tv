"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Feed } from "@/core/content";
import { AUTO_RESUME_MS, applyCommand, type CommandInput } from "@/core/remote";

/**
 * The slideshow's clock, shared by the TV, the admin preview and the landing page's preview. A newer feed waits for
 * the next slide change (so nothing jumps mid-slide); the current slide is kept when the order changes. Paused, it
 * carries on by itself after 15 minutes.
 */
export function useSlideshow(feed: Feed | null, opts: { running: boolean; secondsOverride?: number; immediate?: boolean }) {
  const [shown, setShown] = useState<Feed | null>(feed);
  const pending = useRef<Feed | null>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  /** Bumped on every slide change (even to the same slide), for the progress bar and review rotation. */
  const [turn, setTurn] = useState(0);
  const [reviewTurn, setReviewTurn] = useState(0);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const indexRef = useRef(index);
  indexRef.current = index;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    if (!feed) return;
    const cur = shownRef.current;
    if (!cur || cur.slides.length === 0) {
      setShown(feed);
      pending.current = null;
    } else if (feed !== cur) {
      pending.current = feed;
      if (opts.immediate) {
        // The admin preview: show edits at once, on the same slide.
        const { at } = applyPendingRef.current();
        const i = Math.max(0, at);
        indexRef.current = i;
        setIndex(i);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed]);

  /** Swaps in a waiting feed, keeping the slide on screen; returns the slide ids now in use and where we are. */
  const applyPending = useCallback((): { ids: string[]; at: number } => {
    const cur = shownRef.current;
    const next = pending.current;
    const curIds = cur?.slides.map((s) => s.id) ?? [];
    if (!next) return { ids: curIds, at: indexRef.current };
    pending.current = null;
    const ids = next.slides.map((s) => s.id);
    const curId = curIds[indexRef.current];
    const keep = ids.indexOf(curId ?? "");
    const at = keep >= 0 ? keep : Math.min(indexRef.current, Math.max(0, ids.length - 1)) - 1;
    shownRef.current = next;
    setShown(next);
    return { ids, at };
  }, []);

  const applyPendingRef = useRef(applyPending);
  applyPendingRef.current = applyPending;

  /** next, prev, pause, play, show: the same rules as the phone remote (core/remote.ts). */
  const dispatch = useCallback(
    (cmd: CommandInput) => {
      const moves = cmd.action === "next" || cmd.action === "prev" || cmd.action === "show";
      const { ids, at } = moves ? applyPending() : { ids: shownRef.current?.slides.map((s) => s.id) ?? [], at: indexRef.current };
      const p = applyCommand({ index: at, paused: pausedRef.current, radioOn: false, volume: 0 }, cmd, ids);
      pausedRef.current = p.paused;
      setPaused(p.paused);
      if (moves) {
        indexRef.current = p.index;
        setIndex(p.index);
        setTurn((t) => t + 1);
      }
    },
    [applyPending]
  );

  const slides = shown?.slides ?? [];
  const at = slides.length ? ((index % slides.length) + slides.length) % slides.length : 0;
  const current = slides[at] ?? null;
  const seconds = current ? (opts.secondsOverride ?? current.seconds) : 0;

  // Each slide's timer.
  useEffect(() => {
    if (!opts.running || paused || !current) return;
    const t = setTimeout(() => dispatch({ action: "next" }), seconds * 1000);
    return () => clearTimeout(t);
  }, [opts.running, paused, current, seconds, turn, dispatch]);

  // Reviews: a different one each time round.
  useEffect(() => {
    if (current?.kind === "review") setReviewTurn((n) => n + 1);
  }, [current?.kind, turn]);

  // Nobody leaves it stuck: paused, it carries on after 15 minutes.
  useEffect(() => {
    if (!paused) return;
    const t = setTimeout(() => setPaused(false), AUTO_RESUME_MS);
    return () => clearTimeout(t);
  }, [paused, turn]);

  return { feed: shown, index: at, current, paused, seconds, turn, reviewTurn: Math.max(0, reviewTurn - 1), dispatch };
}
