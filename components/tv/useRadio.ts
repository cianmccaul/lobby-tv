"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RETRY_MS, nextTrack, radioNext, type RadioEvent, type RadioStatus } from "@/core/radio";

type Track = { src: string; title: string; artist: string };

/**
 * Lobby FM on the TV: plays the bundled tracks in turn, quietly under the slides. Each track is fetched (so the
 * TV's offline copy keeps it) and played from memory. If it drops (no Wi-Fi and not saved yet, a decode error, a
 * stall) it tries again every 5 seconds for as long as it's switched on. Browsers refuse sound until someone presses
 * a key or clicks once on the page: that's "blocked", and unblock() (the OK key) tries again inside the key press.
 * The rules are core/radio.ts radioNext.
 */
export function useRadio(tracks: Track[], volume: number) {
  const [status, setStatus] = useState<RadioStatus>("off");
  const [title, setTitle] = useState<string | null>(null);
  const statusRef = useRef<RadioStatus>("off");
  const audio = useRef<HTMLAudioElement | null>(null);
  const track = useRef(0);
  const url = useRef<string | null>(null);
  const loaded = useRef<string | null>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const volRef = useRef(volume);
  volRef.current = volume;

  const send = useCallback((e: RadioEvent) => {
    const n = radioNext(statusRef.current, e);
    statusRef.current = n;
    setStatus(n);
    return n;
  }, []);

  const attempt = useCallback(async () => {
    const a = audio.current;
    const list = tracksRef.current;
    if (!a || !list.length || statusRef.current !== "loading") return;
    clearTimeout(retry.current);
    const t = list[track.current % list.length];
    try {
      if (loaded.current !== t.src) {
        const r = await fetch(t.src);
        if (!r.ok) throw new Error(`track ${r.status}`);
        const blob = await r.blob();
        if (statusRef.current !== "loading") return;
        if (url.current) URL.revokeObjectURL(url.current);
        url.current = URL.createObjectURL(blob);
        a.src = url.current;
        loaded.current = t.src;
      }
      a.volume = Math.max(0, Math.min(1, volRef.current / 100));
      await a.play();
      if (statusRef.current !== "loading") return a.pause();
      send("started");
      setTitle(`${t.title} · ${t.artist}`);
      // Fetch the next track now, so the offline copy has it before it's needed.
      const nxt = list[nextTrack(track.current, list.length) % list.length];
      if (nxt && nxt.src !== t.src) fetch(nxt.src).catch(() => {});
    } catch (err) {
      if (statusRef.current !== "loading") return;
      if ((err as { name?: string })?.name === "NotAllowedError") {
        send("not-allowed");
        return;
      }
      send("dropped");
      retry.current = setTimeout(() => {
        if (send("retry") === "loading") attempt();
      }, RETRY_MS);
    }
  }, [send]);

  const switchOn = useCallback(() => {
    if (statusRef.current === "playing") return;
    if (send("switch-on") === "loading") attempt();
  }, [attempt, send]);
  const switchOff = useCallback(() => {
    clearTimeout(retry.current);
    send("switch-off");
    audio.current?.pause();
    setTitle(null);
  }, [send]);
  /** A key press on the TV: the browser now allows sound. Must run inside the key's handler. */
  const unblock = useCallback(() => {
    if (statusRef.current !== "blocked") return false;
    send("unblock");
    attempt();
    return true;
  }, [attempt, send]);

  useEffect(() => {
    if (audio.current) audio.current.volume = Math.max(0, Math.min(1, volume / 100));
  }, [volume]);

  // The element's own events: the next track when one ends; reconnect when it errors or stalls.
  useEffect(() => {
    const a = new Audio();
    a.preload = "auto";
    audio.current = a;
    const ended = () => {
      if (statusRef.current !== "playing") return;
      track.current = nextTrack(track.current, tracksRef.current.length);
      send("dropped");
      attempt();
    };
    const broke = () => {
      if (statusRef.current !== "playing") return;
      send("dropped");
      clearTimeout(retry.current);
      retry.current = setTimeout(() => {
        if (!a.paused && a.readyState >= 3) {
          statusRef.current = "loading";
          send("started"); // it recovered by itself
          return;
        }
        loaded.current = null;
        if (send("retry") === "loading") attempt();
      }, RETRY_MS);
    };
    a.addEventListener("ended", ended);
    a.addEventListener("error", broke);
    a.addEventListener("stalled", broke);
    return () => {
      clearTimeout(retry.current);
      a.pause();
      a.removeEventListener("ended", ended);
      a.removeEventListener("error", broke);
      a.removeEventListener("stalled", broke);
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, [attempt, send]);

  return { status, title, switchOn, switchOff, unblock };
}
