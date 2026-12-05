"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import "./remote.css";
import { BackToPortfolio, LobbyWordmark } from "@/components/Brand";
import { JoinForm } from "@/components/JoinForm";
import { ApiError, api, channel, getStatus, localCommand, localFeed, localRooms, type Mode, type Msg } from "@/components/link";
import type { Feed, FeedSlide } from "@/core/content";
import { REMOTE_POLL_MS, predict, tvOnline, type CommandInput, type TvState } from "@/core/remote";
import { formatCode } from "@/core/rooms";
import { STATION } from "@/core/radio";
import { PRACTICE } from "@/core/brand";

/**
 * The phone remote (/remote?room=…): what the TV is showing now, Back / Pause / Next, every slide to tap and show,
 * and Lobby FM on/off and volume. Asks every 0.7s while it's on screen (which keeps the TV asking every 0.4s), and
 * stops when the phone locks or the tab is hidden. Shows a press straight away, then what the TV confirms.
 */
export function RemoteApp() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [code, setCode] = useState("");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [state, setState] = useState<TvState | null>(null);
  const [skew, setSkew] = useState(0);
  const [gone, setGone] = useState<"" | "expired" | "elsewhere">("");
  const [error, setError] = useState("");
  const [pressed, setPressed] = useState<{ cmd: CommandInput; at: number } | null>(null);
  const [, tick] = useState(0);
  const chRef = useRef<BroadcastChannel | null>(null);
  const versionRef = useRef<number | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("room");
    setRoomId(id);
    getStatus().then((s) => {
      setMode(s?.shared ? "shared" : "local");
      setReady(true);
    });
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const join = (id: string) => {
    history.replaceState(null, "", `/remote?room=${id}`);
    setGone("");
    setRoomId(id);
  };

  // Shared rooms: ask the server what the TV shows, quickly, while this is on screen.
  useEffect(() => {
    if (mode !== "shared" || !roomId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let n = 0;
    let lastTouch = 0;
    const loadFeed = async () => {
      try {
        setFeed(await api.feed(roomId));
      } catch {}
    };
    api.room(roomId, true).then((r) => setCode(r.code), (e) => e instanceof ApiError && e.status === 404 && setGone("expired"));
    const ask = async () => {
      if (document.hidden) return void (timer = setTimeout(ask, 1000));
      try {
        const touch = Date.now() - lastTouch > 60_000;
        const r = await api.remotePoll(roomId, { wake: n++ % 4 === 0, touch });
        if (touch) lastTouch = Date.now();
        if (stop) return;
        setState(r.state);
        setSkew(r.now - Date.now());
        if (r.version !== versionRef.current) {
          versionRef.current = r.version;
          loadFeed();
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          setGone("expired");
          return;
        }
      }
      if (!stop) timer = setTimeout(ask, REMOTE_POLL_MS);
    };
    ask();
    const wake = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        n = 0;
        ask();
      }
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [mode, roomId]);

  // Rooms on one computer: talk to the TV tab directly.
  useEffect(() => {
    if (mode !== "local" || !roomId) return;
    const room = localRooms.get(roomId);
    if (!room) return setGone("elsewhere");
    setCode(room.code);
    setFeed(localFeed(room, null));
    const ch = channel(roomId);
    if (!ch) return;
    chRef.current = ch;
    ch.onmessage = (e: MessageEvent<Msg>) => {
      if (e.data.t === "state") setState(e.data.state);
      if (e.data.t === "content") {
        const r = localRooms.get(roomId);
        if (r) setFeed(localFeed(r, null));
      }
    };
    const hello = () => !document.hidden && ch.postMessage({ t: "hello" } satisfies Msg);
    hello();
    localRooms.touch(roomId);
    const t = setInterval(hello, 2000);
    return () => {
      clearInterval(t);
      ch.close();
      chRef.current = null;
    };
  }, [mode, roomId]);

  const send = useCallback(
    async (cmd: CommandInput) => {
      if (!roomId) return;
      setError("");
      setPressed({ cmd, at: Date.now() + skew });
      if (navigator.vibrate) navigator.vibrate(8);
      try {
        if (mode === "local") {
          if (chRef.current) localCommand(chRef.current, cmd);
          localRooms.touch(roomId);
        } else await api.command(roomId, cmd);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) setGone("expired");
        else setError(e instanceof Error ? e.message : "That didn't reach the TV. Try again.");
      }
    },
    [mode, roomId, skew]
  );

  // Volume slider: send where it settles, not every step.
  const [slider, setSlider] = useState<number | null>(null);
  const volTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const slide = (v: number) => {
    setSlider(v);
    clearTimeout(volTimer.current);
    volTimer.current = setTimeout(() => {
      send({ action: "volume", value: v });
      setTimeout(() => setSlider(null), 1500);
    }, 180);
  };

  if (!ready)
    return (
      <Shell>
        <p className="muted">Loading…</p>
      </Shell>
    );

  if (!roomId || gone)
    return (
      <Shell>
        <div className="r-join card">
          <h1>{gone === "expired" ? "This room has expired" : gone === "elsewhere" ? "That TV isn't in this browser" : "Open the remote"}</h1>
          <p className="muted">
            {gone === "expired"
              ? "Rooms close after 2 hours with nobody using them. Reload the TV for a new code, then type it here."
              : gone === "elsewhere"
                ? "The phone remote isn't set up on this server, so the TV and the remote have to be tabs in the same browser."
                : "Type the code on the TV, or scan the QR code on the TV with your phone's camera."}
          </p>
          {mode === "local" && <LocalNote />}
          <JoinForm mode={mode} onJoined={join} what="remote" />
          <p className="muted r-small">
            No TV open yet? <a href="/tv" target="_blank" rel="noopener">Open the TV</a> on a computer or a big screen first.
          </p>
        </div>
      </Shell>
    );

  const slides = feed?.slides ?? [];
  const ids = slides.map((s) => s.id);
  const now = Date.now() + skew;
  const online = tvOnline(state, now);
  const view = predict(online ? state : null, pressed && now - pressed.at < 3000 ? pressed : null, ids);
  const current = slides.find((s) => s.id === view.slideId) ?? null;
  const at = current ? ids.indexOf(current.id) + 1 : 0;
  const radioOn = online && !!(pressed && now - pressed.at < 3000 && pressed.cmd.action.startsWith("radio") ? view.radioOn : state!.radio !== "off");
  const volume = slider ?? view.volume ?? 40;

  return (
    <Shell code={code}>
      {mode === "local" && <LocalNote />}
      <section className="r-now card" aria-labelledby="now-h" data-testid="now">
        <Thumb slide={current} />
        <div className="r-now-text">
          <h1 id="now-h" className="r-label">Showing now</h1>
          <p className="r-title" data-testid="now-title">{current ? current.title : online ? "Starting…" : "—"}</p>
          <p className={`r-status${online ? " is-on" : ""}`} data-testid="tv-status">
            <span className="dot" aria-hidden="true" />
            {!online ? "Waiting for the TV… keep the TV page open" : state?.blank ? "Closed: screen blank outside opening hours" : view.paused ? `Paused · ${at} of ${slides.length}` : `Playing · ${at} of ${slides.length}`}
          </p>
        </div>
      </section>

      <div className="r-pad" role="group" aria-label="Slideshow">
        <button className="btn btn-secondary" disabled={!slides.length} onClick={() => send({ action: "prev" })} aria-label="Back one slide">
          <span aria-hidden="true">◀</span> Back
        </button>
        {view.paused ? (
          <button className="btn btn-primary" onClick={() => send({ action: "play" })} data-testid="play">
            <span aria-hidden="true">▶</span> Play
          </button>
        ) : (
          <button className="btn btn-primary" onClick={() => send({ action: "pause" })} data-testid="pause">
            <span aria-hidden="true">❚❚</span> Pause
          </button>
        )}
        <button className="btn btn-secondary" disabled={!slides.length} onClick={() => send({ action: "next" })} aria-label="Next slide">
          Next <span aria-hidden="true">▶</span>
        </button>
      </div>
      {error && (
        <p className="note note-warn" role="alert">
          {error}
        </p>
      )}

      <section className="r-radio card" aria-labelledby="radio-h">
        <div className="r-radio-top">
          <div>
            <h2 id="radio-h" className="r-label">Radio</h2>
            <p className="r-title-sm">{STATION}</p>
            <p className="r-radio-state" data-testid="radio-state">
              {!online ? "—" : radioText(state!, radioOn)}
            </p>
          </div>
          <button className={`btn ${radioOn ? "btn-secondary" : "btn-primary"}`} onClick={() => send({ action: radioOn ? "radio-off" : "radio-on" })} aria-pressed={radioOn} data-testid="radio-toggle">
            {radioOn ? "Radio off" : "Radio on"}
          </button>
        </div>
        {online && state?.radio === "blocked" && (
          <p className="note note-warn" data-testid="radio-blocked">
            <strong>Press OK on the TV&apos;s remote once</strong>
            TV browsers won&apos;t play sound until someone presses a key. On a computer, click the TV page once.
          </p>
        )}
        <div className="r-vol">
          <button className="btn btn-secondary r-icon" onClick={() => send({ action: "vol-down" })} aria-label="Volume down">
            −
          </button>
          <label className="sr-only" htmlFor="vol">
            Volume
          </label>
          <input id="vol" type="range" min={0} max={100} step={5} value={volume} onChange={(e) => slide(Number(e.target.value))} aria-valuetext={`${volume}%`} />
          <button className="btn btn-secondary r-icon" onClick={() => send({ action: "vol-up" })} aria-label="Volume up">
            +
          </button>
          <span className="r-volnum" aria-hidden="true">
            {volume}%
          </span>
        </div>
      </section>

      <section aria-labelledby="slides-h">
        <h2 id="slides-h" className="r-h2">
          Tap a slide to show it
        </h2>
        <p className="muted r-small">It stays on screen until you press Play (or for 15 minutes).</p>
        <ul className="r-grid">
          {slides.map((s) => (
            <li key={s.id}>
              <button className={`r-tile${current?.id === s.id ? " is-now" : ""}`} onClick={() => send({ action: "show", slideId: s.id })} aria-pressed={current?.id === s.id} data-slide={s.id}>
                <Thumb slide={s} />
                <span>{s.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <footer className="r-foot">
        <a className="btn btn-secondary" href={`/admin?room=${roomId}`}>
          Edit slides, hours and radio
        </a>
        <p className="muted r-small">Rooms close after 2 hours with nobody using them. {PRACTICE.name} is a made-up practice.</p>
      </footer>
    </Shell>
  );
}

function radioText(s: TvState, on: boolean) {
  if (!on) return "Off";
  if (s.radio === "playing") return `Playing${s.track ? ` · ${s.track}` : ""} · ${s.volume}%`;
  if (s.radio === "blocked") return "Waiting for one key press on the TV";
  return "Connecting…";
}

function LocalNote() {
  return (
    <p className="note" data-testid="local-note">
      <strong>One computer only</strong>
      The phone remote isn&apos;t set up on this server, so the remote works in another tab or window of the same browser as the TV.
    </p>
  );
}

function Thumb({ slide }: { slide: FeedSlide | null }) {
  if (!slide) return <span className="r-thumb r-thumb-empty" aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element
  if (slide.thumb) return <img className="r-thumb" src={slide.thumb} alt="" draggable={false} />;
  return (
    <span className={`r-thumb r-thumb-${slide.kind}`} aria-hidden="true">
      {slide.title}
    </span>
  );
}

function Shell({ children, code }: { children: React.ReactNode; code?: string }) {
  return (
    <main className="remote">
      <BackToPortfolio />
      <header className="r-head">
        <a href="/" className="r-brand" aria-label="Lobby home">
          <LobbyWordmark />
        </a>
        {code && (
          <span className="r-code" data-testid="room-code">
            <span className="sr-only">Room code </span>
            {formatCode(code)}
          </span>
        )}
      </header>
      {children}
    </main>
  );
}
