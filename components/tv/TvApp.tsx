"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_CONTENT, normaliseContent, publicFeed, type Feed } from "@/core/content";
import { isBlank } from "@/core/hours";
import { IDLE_MS, applyCommand, commandsAfter, tvPollDelay, type Command, type TvState } from "@/core/remote";
import { formatCode } from "@/core/rooms";
import { STATION } from "@/core/radio";
import { ApiError, api, channel, getStatus, getWeather, localFeed, localRooms, type Mode, type Msg, type RoomInfo } from "@/components/link";
import { Stage, qrSvg } from "./Stage";
import { useRadio } from "./useRadio";
import { useSlideshow } from "./useSlideshow";

/**
 * The TV (/tv). Opens on an intro: the slideshow already playing in a framed preview, the pairing QR and code so a
 * phone can be the remote, and a Start button. OK (Enter) or a click starts it full screen; on its own it starts
 * after 20 seconds, so a TV nobody touches still runs. Running, the TV's own remote works too: ◀ ▶ step, OK pauses
 * and plays. Paused, nothing is drawn over the slide. Esc, a TV remote's Back, leaving full screen or the Exit
 * button (it shows when the mouse moves or the screen is touched) go back to the intro.
 *
 * Offline: the service worker (public/tv-sw.js) keeps the page, its code, the feed, the pictures and the radio
 * tracks, and the last feed is saved here too, so it opens and runs with no Wi-Fi. Weather and next-free times drop
 * out once the saved feed is 2 hours old. It reloads itself only when a new version is deployed.
 */
const SAVED_ROOM = "lobby:tv-room";
const SAVED_FEED = "lobby:tv-feed";
const STATUS_EVERY_MS = 60_000;
const FEED_EVERY_MS = 10 * 60_000;
const AUTO_START_MS = 20_000;
/** After someone exits by hand, the intro waits longer before starting again (but does, in case it was a slip). */
const AUTO_RESTART_MS = 120_000;
/** The Exit button hides this long after the mouse or a finger last moved. */
const EXIT_SHOW_MS = 2500;
/** The pairing card hides once a phone has the remote open, and comes back a minute after it's closed. */
const REMOTE_GONE_MS = 60_000;

type SavedRoom = RoomInfo & { mode: Mode };
const readJson = <T,>(k: string): T | null => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const writeJson = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};
/** Fetch every picture once, so the offline copy (the service worker) has them all before they're needed. */
let warming = "";
async function warmPictures(f: Feed) {
  const urls = f.slides.flatMap((s) => (s.img ? [s.img] : []));
  const key = urls.join(",");
  if (key === warming) return;
  warming = key;
  for (const u of urls) await fetch(u).catch(() => null);
}
const demoFeed = () => publicFeed({ content: normaliseContent(DEFAULT_CONTENT), version: 0, now: new Date(), weather: null });

export function TvApp() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [started, setStarted] = useState(false);
  const [problem, setProblem] = useState("");
  const [remoteSeen, setRemoteSeen] = useState(0);
  const [radioWanted, setRadioWanted] = useState(false);
  const [volume, setVolume] = useState<number | null>(null);
  const [origin, setOrigin] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [autoAt, setAutoAt] = useState<number | null>(null);
  const [exitShown, setExitShown] = useState(false);
  const show = useSlideshow(feed, { running: true }); // runs in the intro's preview too
  const portrait = useMedia("(orientation: portrait) and (pointer: coarse)");
  const vol = volume ?? feed?.radio.volume ?? 40;
  const radio = useRadio(feed?.radio.tracks ?? [], vol);
  const blank = feed ? isBlank(feed.hours, new Date(now)) : false;

  const roomRef = useRef<RoomInfo | null>(null);
  const modeRef = useRef<Mode | null>(null);
  const versionRef = useRef<number | null>(null);
  const activeAt = useRef(Date.now());
  const weatherRef = useRef<{ at: number; line: string | null } | null>(null);

  // ---------------------------------------------------------------- the feed

  const takeFeed = useCallback((f: Feed, save: boolean) => {
    versionRef.current = f.version;
    setFeed(f);
    if (save) {
      writeJson(SAVED_FEED, f);
      warmPictures(f);
    }
  }, []);

  const newRoom = useCallback(async (m: Mode): Promise<RoomInfo | null> => {
    try {
      const r = m === "shared" ? await api.createRoom() : localRooms.create();
      const info = { id: r.id, code: r.code };
      writeJson(SAVED_ROOM, { ...info, mode: m } satisfies SavedRoom);
      roomRef.current = info;
      setRoom(info);
      setProblem("");
      return info;
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 429 ? "Too many new rooms from here just now. Trying again in a minute." : "Can't reach Lobby to make a room. Trying again in a minute.");
      return null;
    }
  }, []);

  const loadFeed = useCallback(async () => {
    const m = modeRef.current;
    const r = roomRef.current;
    if (!m || !r) return;
    if (m === "shared") {
      try {
        takeFeed(await api.feed(r.id), true);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          const fresh = await newRoom("shared");
          if (fresh) takeFeed(await api.feed(fresh.id), true);
        }
      }
      return;
    }
    let data = localRooms.get(r.id);
    if (!data) {
      const fresh = await newRoom("local");
      data = fresh ? localRooms.get(fresh.id) : null;
    }
    if (!data) return;
    if (!weatherRef.current || Date.now() - weatherRef.current.at > FEED_EVERY_MS) weatherRef.current = { at: Date.now(), line: await getWeather() };
    takeFeed(localFeed(data, weatherRef.current.line), true);
  }, [newRoom, takeFeed]);

  // ---------------------------------------------------------------- start-up: offline copy, room, feed

  useEffect(() => {
    setOrigin(location.origin);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/tv-sw.js", { scope: "/tv" }).catch(() => {});
    const fresh = new URLSearchParams(location.search).get("new") === "1";
    const saved = fresh ? null : readJson<SavedRoom>(SAVED_ROOM);
    const savedFeed = fresh ? null : readJson<Feed>(SAVED_FEED);
    if (savedFeed?.slides) takeFeed(savedFeed, false);
    else takeFeed(demoFeed(), false);
    let build: string | null = null;
    let alive = true;
    (async () => {
      const st = await getStatus();
      if (!alive) return;
      build = st?.build ?? null;
      const m: Mode = st ? (st.shared ? "shared" : "local") : (saved?.mode ?? "local");
      modeRef.current = m;
      setMode(m);
      if (saved && saved.mode === m && (m === "shared" || localRooms.get(saved.id))) {
        roomRef.current = { id: saved.id, code: saved.code };
        setRoom(roomRef.current);
      } else if (st || m === "local") await newRoom(m);
      if (st) await loadFeed();
    })();
    // A new deploy: reload (only then). A room that couldn't be made: try again.
    const t = setInterval(async () => {
      const st = await getStatus();
      if (!st) return;
      if (build === null) build = st.build;
      else if (st.build !== build || (st.shared ? "shared" : "local") !== modeRef.current) {
        try {
          const c = await caches.open("lobby-tv-v1");
          for (const k of await c.keys()) if (new URL(k.url).pathname.startsWith("/_next/static/")) await c.delete(k);
        } catch {}
        location.reload();
        return;
      }
      if (!roomRef.current && modeRef.current) {
        if (await newRoom(modeRef.current)) loadFeed();
      }
    }, STATUS_EVERY_MS);
    const f = setInterval(() => loadFeed(), FEED_EVERY_MS);
    const c = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      alive = false;
      clearInterval(t);
      clearInterval(f);
      clearInterval(c);
    };
  }, [loadFeed, newRoom, takeFeed]);

  // ---------------------------------------------------------------- commands (phone remote, TV remote)

  const wentFull = useRef(false);
  const live = useRef({ show, radio, vol, radioWanted, started });
  live.current = { show, radio, vol, radioWanted, started };

  const run = useCallback((cmd: Command | { action: Command["action"]; slideId?: string; value?: number }) => {
    const l = live.current;
    activeAt.current = Date.now();
    switch (cmd.action) {
      case "radio-on":
        setRadioWanted(true);
        l.radio.switchOn();
        return;
      case "radio-off":
        setRadioWanted(false);
        l.radio.switchOff();
        return;
      case "vol-up":
      case "vol-down":
      case "volume":
        setVolume(applyCommand({ index: 0, paused: false, radioOn: true, volume: l.vol }, cmd, []).volume);
        return;
      default:
        setStarted(true);
        l.show.dispatch(cmd);
    }
  }, []);

  const state = useCallback(
    (): Omit<TvState, "at"> => ({ slideId: show.current?.id ?? null, paused: show.paused, blank, radio: radio.status, volume: vol, track: radio.status === "playing" ? radio.title : null }),
    [show.current, show.paused, blank, radio.status, radio.title, vol]
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  // Shared rooms: ask the server; quickly while the remote is open, slowly otherwise. Not at all while the tab is
  // hidden (a real TV never is; a forgotten laptop tab shouldn't cost Redis commands all month), and at once when
  // it's back.
  useEffect(() => {
    if (mode !== "shared" || !room) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSeq: number | null = null;
    let asking = false;
    const tick = async () => {
      let wait = IDLE_MS;
      if (document.hidden) return; // the visibility listener restarts it
      asking = true;
      try {
        const r = await api.tvPoll(room.id, stateRef.current());
        if (stop) return;
        if (r.awake) {
          activeAt.current = Date.now();
          setRemoteSeen(Date.now());
        }
        const next = commandsAfter(r.cmds, lastSeq);
        lastSeq = next.lastSeq;
        next.run.forEach(run);
        if (r.version !== versionRef.current) loadFeed();
        wait = tvPollDelay({ awake: r.awake, sinceActiveMs: Date.now() - activeAt.current });
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          const fresh = await newRoom("shared");
          if (fresh) await loadFeed();
          return; // the room changed: this loop ends and a new one starts
        }
        wait = 5000;
      } finally {
        asking = false;
        if (!stop) timer = setTimeout(tick, wait);
      }
    };
    const back = () => {
      if (document.hidden || stop || asking) return; // (one in flight schedules the next itself)
      clearTimeout(timer);
      tick();
    };
    document.addEventListener("visibilitychange", back);
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [mode, room, run, loadFeed, newRoom]);

  // Rooms on one computer: the remote and admin are other tabs.
  const chRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (mode !== "local" || !room) return;
    const ch = channel(room.id);
    if (!ch) return;
    chRef.current = ch;
    let lastSeq = 0;
    const report = () => ch.postMessage({ t: "state", state: { ...stateRef.current(), at: Date.now() } } satisfies Msg);
    ch.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.t === "cmd" && m.cmd.seq > lastSeq) {
        lastSeq = m.cmd.seq;
        run(m.cmd);
      } else if (m.t === "hello") {
        setRemoteSeen(Date.now());
        localRooms.touch(room.id);
        report();
      } else if (m.t === "content") loadFeed();
    };
    report();
    return () => {
      ch.close();
      chRef.current = null;
    };
  }, [mode, room, run, loadFeed]);
  useEffect(() => {
    chRef.current?.postMessage({ t: "state", state: { ...state(), at: Date.now() } } satisfies Msg);
  }, [state]);

  // ---------------------------------------------------------------- start, keys, radio

  const begin = useCallback(() => {
    if (live.current.started) return;
    setStarted(true);
    if (feed?.radio.autoStart || live.current.radioWanted) {
      setRadioWanted(true);
      radio.switchOn(); // inside the key press or click, so the browser allows sound
    }
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    try {
      const p = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.();
      Promise.resolve(p)
        .then(() => {
          wentFull.current = !!document.fullscreenElement;
          // Phones: turn the picture sideways where the browser allows it (Android); iPhones get a "turn it" hint.
          const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
          return o?.lock?.("landscape");
        })
        .catch(() => {});
    } catch {}
  }, [feed?.radio.autoStart, radio]);

  /** Back to the intro. The radio rests (it comes back on Start if it was on). */
  const stop = useCallback(() => {
    if (!live.current.started) return;
    setStarted(false);
    setAutoAt(Date.now() + AUTO_RESTART_MS);
    setExitShown(false);
    live.current.radio.switchOff();
    wentFull.current = false;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  // Starts by itself (20 s after it opens; 2 min after someone exits), so a TV nobody touches still runs.
  useEffect(() => {
    if (!started && feed && autoAt === null) setAutoAt(Date.now() + AUTO_START_MS);
  }, [started, feed, autoAt]);
  useEffect(() => {
    if (started || autoAt === null) return;
    const t = setTimeout(() => {
      setStarted(true);
      if (live.current.show.feed?.radio.autoStart || live.current.radioWanted) {
        setRadioWanted(true);
        live.current.radio.switchOn(); // probably blocked until someone presses OK: the remote says so
      }
    }, Math.max(0, autoAt - Date.now()));
    return () => clearTimeout(t);
  }, [started, autoAt]);

  // Leaving full screen (Esc on a laptop, the phone's back gesture) is leaving the TV.
  useEffect(() => {
    const change = () => {
      if (!document.fullscreenElement && wentFull.current) stop();
    };
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, [stop]);

  // The Exit button, and the cursor, show while the mouse or a finger moves; a TV with no mouse never sees either.
  useEffect(() => {
    if (!started) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const moved = () => {
      setExitShown(true);
      clearTimeout(t);
      t = setTimeout(() => setExitShown(false), EXIT_SHOW_MS);
    };
    addEventListener("pointermove", moved);
    addEventListener("pointerdown", moved);
    return () => {
      clearTimeout(t);
      removeEventListener("pointermove", moved);
      removeEventListener("pointerdown", moved);
    };
  }, [started]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const l = live.current;
      if (e.key === "Escape" || e.key === "GoBack" || e.key === "BrowserBack") {
        if (l.started) {
          e.preventDefault();
          stop();
        }
      } else if (e.key === "Enter" || e.key === " " || e.key === "MediaPlayPause") {
        if (!l.started && e.target instanceof HTMLElement && e.target.closest("a, button:not(.tv-start-btn)")) return; // the intro's own links
        e.preventDefault();
        if (!l.started) return begin();
        if (l.radio.unblock()) return;
        l.show.dispatch({ action: l.show.paused ? "play" : "pause" });
      } else if (e.key === "ArrowRight" || e.key === "MediaTrackNext" || e.key === "ArrowLeft" || e.key === "MediaTrackPrevious") {
        e.preventDefault();
        const action = e.key === "ArrowRight" || e.key === "MediaTrackNext" ? "next" : "prev";
        // In the intro, ◀ ▶ step the preview; the phone remote's buttons start the TV (see run).
        if (l.started) run({ action });
        else l.show.dispatch({ action });
      }
    };
    const click = () => live.current.radio.unblock();
    addEventListener("keydown", key);
    addEventListener("pointerdown", click);
    return () => {
      removeEventListener("keydown", key);
      removeEventListener("pointerdown", click);
    };
  }, [begin, run, stop]);

  // Closed (blank outside hours): the radio rests too, and comes back when the practice opens.
  useEffect(() => {
    if (blank) radio.switchOff();
    else if (radioWanted && started) radio.switchOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blank]);

  // ---------------------------------------------------------------- the picture

  const remoteUrl = room && origin ? `${origin}/remote?room=${room.id}` : "";
  const remoteHere = Date.now() - remoteSeen < REMOTE_GONE_MS;
  // Not on the Next free slide: it has its own (booking) QR code, and two would confuse.
  const showPair = started && !show.paused && !blank && !remoteHere && show.current?.kind !== "next";

  const pairing = <Pairing mode={mode} code={room?.code ?? null} url={remoteUrl} problem={problem} big={!started} />;
  const stage = (fit: "screen" | "box") => (
    <Stage
      fit={fit}
      feed={show.feed}
      index={show.index}
      turn={show.turn}
      reviewTurn={show.reviewTurn}
      paused={show.paused}
      seconds={show.seconds}
      bookUrl={origin ? `${origin}/book` : ""}
      label={fit === "box" ? `What the waiting room sees: ${show.current?.title ?? "loading"}` : undefined}
    >
      {fit === "screen" && showPair && pairing}
      {fit === "screen" && !show.paused && !blank && radio.status === "blocked" && <div className="tv-toast">♪ {STATION}: press OK on the remote once to let it play</div>}
    </Stage>
  );

  return (
    <main
      className={`tv${started ? " tv-on" : " tv-intro-on"}${started && !exitShown ? " no-cursor" : ""}`}
      data-testid="tv"
      data-mode={mode ?? ""}
      data-room={room?.id ?? ""}
      data-code={room?.code ?? ""}
      data-slide={show.current?.id ?? ""}
      data-paused={show.paused ? "1" : "0"}
      data-started={started ? "1" : "0"}
      data-radio={radio.status}
      data-volume={vol}
      data-version={feed?.version ?? ""}
    >
      <h1 className="sr-only">{feed ? "Brightside Dental waiting-room screen" : "Loading"}</h1>
      {started ? (
        <>
          {stage("screen")}
          {exitShown && (
            <button type="button" className="tv-exit" onClick={stop}>
              <span aria-hidden="true">✕</span> Exit
            </button>
          )}
          {portrait && !blank && <p className="tv-rotate">Turn your phone sideways for the full picture</p>}
          {blank && <div className="tv-blank" data-testid="tv-blank" />}
        </>
      ) : (
        <Intro autoAt={autoAt} onStart={begin} preview={stage("box")} pairing={pairing} blank={blank} />
      )}
    </main>
  );
}

/** Before it starts: what the TV will show, playing in a frame, with Start and the pairing code beside it. */
function Intro({ autoAt, onStart, preview, pairing, blank }: { autoAt: number | null; onStart: () => void; preview: React.ReactNode; pairing: React.ReactNode; blank: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = autoAt === null ? null : Math.max(0, Math.ceil((autoAt - now) / 1000));
  const inWords = left === null ? "" : left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : `${left} s`;
  return (
    <div className="tv-intro">
      <header className="ti-top">
        <a href="/" className="ti-back">
          <span aria-hidden="true">←</span> Lobby
        </a>
        <span className="ti-tag">Demo TV · Brightside Dental (a made-up practice)</span>
      </header>
      <div className="ti-main">
        <div className="ti-screen">
          <div className="ti-bezel">{preview}</div>
          {blank && <p className="ti-note">Outside opening hours the TV goes black. That&apos;s set in the admin.</p>}
        </div>
        <div className="ti-side">
          <h2 className="ti-title">This is the waiting-room TV</h2>
          <p className="ti-lede">It&apos;s already running in the frame. Start it to fill the screen, then work it from your phone.</p>
          <button type="button" autoFocus onClick={onStart} className="tv-start-btn">
            Start full screen
          </button>
          <p className="ti-hint" data-testid="auto-start">
            Or press OK on the TV&apos;s remote{inWords && <>. Starts by itself in {inWords}</>}.
            <span className="ti-esc"> Esc or Exit brings you back here.</span>
          </p>
          <p className="ti-phone">On a phone? Turn it sideways once it&apos;s full screen.</p>
          {pairing}
        </div>
      </div>
    </div>
  );
}

/** Whether a media query matches, kept up to date. */
function useMedia(q: string) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const m = matchMedia(q);
    const set = () => setOn(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, [q]);
  return on;
}

function Pairing({ mode, code, url, problem, big = false }: { mode: Mode | null; code: string | null; url: string; problem: string; big?: boolean }) {
  const [qr, setQr] = useState("");
  useEffect(() => setQr(url && mode === "shared" ? qrSvg(url) : ""), [url, mode]);
  const host = url ? new URL(url).host : "";
  return (
    <div className={`pair${big ? " pair-big" : ""}`} data-testid="pairing">
      {qr && <div className="pair-qr" dangerouslySetInnerHTML={{ __html: qr }} />}
      <div className="pair-text">
        <p className="pair-title">{mode === "local" ? "Control this TV from another tab" : "Control this TV from your phone"}</p>
        {problem ? (
          <p className="pair-sub">{problem}</p>
        ) : mode === "local" ? (
          <p className="pair-sub">Phone remote isn&apos;t set up on this server. Open {host}/remote in another tab on this computer and type:</p>
        ) : (
          <p className="pair-sub">Scan the code, or go to {host || "this site"}/remote and type:</p>
        )}
        <p className="pair-code" aria-label={code ? `Code ${code.split("").join(" ")}` : "Making a code"}>{code ? formatCode(code) : "· · ·"}</p>
      </div>
    </div>
  );
}
