/**
 * Lobby FM (demo): background radio under the slides, made of royalty-free tracks bundled with the app (CC0, see
 * CREDITS.md), never a real station. Off until switched on. Pure state rules here, unit-tested (tests/radio.test.ts);
 * the TV's player is components/tv/useRadio.ts.
 */
export const STATION = "Lobby FM (demo)";

export type Track = { src: string; title: string; artist: string; source: string };
const fs = (path: string) => `https://freesound.org/people/${path}`;
export const TRACKS: Track[] = [
  { src: "/radio/track-1.mp3", title: "Relaxation Music #29", artist: "ZHRØ", source: fs("ZHR%C3%98/sounds/533141/") },
  { src: "/radio/track-2.mp3", title: "Relaxation Music #30", artist: "ZHRØ", source: fs("ZHR%C3%98/sounds/534194/") },
  { src: "/radio/track-3.mp3", title: "Relaxation Music #40", artist: "ZHRØ", source: fs("ZHR%C3%98/sounds/547270/") },
  { src: "/radio/track-4.mp3", title: "Relaxation Music #49", artist: "ZHRØ", source: fs("ZHR%C3%98/sounds/562732/") },
  { src: "/radio/track-5.mp3", title: "Relaxation Music #43", artist: "ZHRØ", source: fs("ZHR%C3%98/sounds/553761/") },
];

/**
 * off: not wanted. loading: wanted, fetching or reconnecting. playing. blocked: wanted, but the browser won't play
 * sound until someone presses a key or clicks on the TV page once.
 */
export const RADIO_STATUSES = ["off", "loading", "playing", "blocked"] as const;
export type RadioStatus = (typeof RADIO_STATUSES)[number];
export type RadioEvent =
  | "switch-on" // the remote, the TV's OK key, or "start with the slideshow"
  | "switch-off"
  | "started" // audio.play() resolved
  | "not-allowed" // audio.play() refused: no key press yet
  | "dropped" // the track failed to load, stalled or errored: try again in RETRY_MS
  | "retry"
  | "unblock"; // a key press on the TV while blocked

/** Reconnect after this long when the music drops (no Wi-Fi and the track isn't saved yet, a decode error…). */
export const RETRY_MS = 5000;

export function radioNext(s: RadioStatus, e: RadioEvent): RadioStatus {
  if (e === "switch-off") return "off";
  if (e === "switch-on") return s === "playing" ? "playing" : "loading";
  if (s === "off") return "off"; // nothing else wakes it up
  switch (e) {
    case "started":
      return "playing";
    case "not-allowed":
      return "blocked";
    case "dropped":
      return s === "blocked" ? "blocked" : "loading";
    case "retry":
      return s === "blocked" ? "blocked" : "loading";
    case "unblock":
      return s === "blocked" ? "loading" : s;
  }
}

export const isRadioStatus = (v: unknown): v is RadioStatus => typeof v === "string" && (RADIO_STATUSES as readonly string[]).includes(v);

export const clampVolume = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 30);
/** The remote's − and + buttons: 10 at a time, never past 0 or 100. */
export const stepVolume = (v: number, dir: 1 | -1) => clampVolume(Math.round(v / 10) * 10 + dir * 10);
export const nextTrack = (i: number, n: number) => (n > 0 ? (i + 1) % n : 0);
