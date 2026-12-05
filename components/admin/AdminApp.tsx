"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./admin.css";
import { BackToPortfolio, LobbyWordmark } from "@/components/Brand";
import { JoinForm } from "@/components/JoinForm";
import { ApiError, api, channel, getStatus, getWeather, localRooms, type Mode, type Msg } from "@/components/link";
import { Stage } from "@/components/tv/Stage";
import { useSlideshow } from "@/components/tv/useSlideshow";
import { BUILT_IN_HELP, DEFAULT_CONTENT, LIMITS, normaliseContent, publicFeed, slideKind, slideTitle, unusedPhotos, type Content } from "@/core/content";
import { DAYS, DAY_NAME } from "@/core/hours";
import { photoThumb } from "@/core/photos";
import { STATION, TRACKS } from "@/core/radio";
import { tvOnline, type TvState } from "@/core/remote";
import { formatCode } from "@/core/rooms";
import { PRACTICE } from "@/core/brand";

/**
 * The admin page (/admin?room=…): the slides in order (drag to reorder), what the built-in slides say, pictures from
 * the built-in library, opening hours with "blank outside hours", the radio, and a live preview with Back / Pause /
 * Next under it. Saves as you go; the TV picks changes up between slides. No uploads in the public demo.
 */
type SaveState = "idle" | "saving" | "saved" | "error";

export function AdminApp() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [ready, setReady] = useState(false);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [draft, setDraft] = useState<Content | null>(null);
  const [version, setVersion] = useState(1);
  const [save, setSave] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const [gone, setGone] = useState("");
  const [tv, setTv] = useState<{ state: TvState | null; skew: number }>({ state: null, skew: 0 });
  const [weather, setWeather] = useState<string | null>(null);
  const [bookUrl, setBookUrl] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setRoomId(new URLSearchParams(location.search).get("room"));
    setBookUrl(`${location.origin}/book`);
    getStatus().then((s) => {
      setMode(s?.shared ? "shared" : "local");
      setReady(true);
    });
    getWeather().then(setWeather);
  }, []);

  // Load the room.
  useEffect(() => {
    if (!mode || !roomId) return;
    if (mode === "local") {
      const r = localRooms.get(roomId);
      if (!r) return setGone("That TV isn't in this browser. Without the phone remote set up, open the admin page in the same browser as the TV.");
      setCode(r.code);
      setDraft(r.content);
      setVersion(r.version);
      return;
    }
    api.room(roomId, true).then(
      (r) => {
        setCode(r.code);
        setDraft(r.content);
        setVersion(r.version);
      },
      (e) => setGone(e instanceof ApiError && e.status === 404 ? "This room has expired. Rooms close after 2 hours with nobody using them. Reload the TV for a new code." : "Couldn't load this room. Try again in a minute.")
    );
  }, [mode, roomId]);

  // Is the TV on? Asking wakes it (so it reports, and picks up saves quickly) and keeps the room alive, but only while this tab is on screen.
  useEffect(() => {
    if (mode !== "shared" || !roomId) return;
    let n = 0;
    const ask = () =>
      !document.hidden &&
      api.remotePoll(roomId, { wake: true, touch: n++ % 12 === 0 }).then(
        (r) => setTv({ state: r.state, skew: r.now - Date.now() }),
        () => {}
      );
    ask();
    const t = setInterval(ask, 5000);
    return () => clearInterval(t);
  }, [mode, roomId]);
  const chRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (mode !== "local" || !roomId) return;
    const ch = channel(roomId);
    chRef.current = ch;
    if (ch) ch.onmessage = (e: MessageEvent<Msg>) => e.data.t === "state" && setTv({ state: e.data.state, skew: 0 });
    return () => {
      ch?.close();
      chRef.current = null;
    };
  }, [mode, roomId]);

  const persist = useCallback(
    async (c: Content) => {
      if (!roomId) return;
      setSave("saving");
      try {
        if (mode === "local") {
          const r = localRooms.save(roomId, c);
          if (!r) throw new Error("This room isn't in this browser any more.");
          setVersion(r.version);
          chRef.current?.postMessage({ t: "content", version: r.version } satisfies Msg);
        } else setVersion((await api.save(roomId, c)).version);
        setSave("saved");
        setError("");
      } catch (e) {
        setSave("error");
        setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
      }
    },
    [mode, roomId]
  );

  /** Every change: shown in the preview at once, saved after a short pause in typing. */
  const change = useCallback(
    (next: Content, now = false) => {
      setDraft(next);
      setSave("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => persist(normaliseContent(next)), now ? 0 : 600);
    },
    [persist]
  );

  const feed = useMemo(() => (draft ? publicFeed({ content: normaliseContent(draft), version, now: new Date(), weather }) : null), [draft, version, weather]);
  const show = useSlideshow(feed, { running: true, immediate: true });

  if (!ready)
    return (
      <Shell>
        <p className="muted">Loading…</p>
      </Shell>
    );
  if (!roomId || gone)
    return (
      <Shell>
        <div className="a-join card">
          <h1>{gone ? "Can't open this room" : "Edit a TV's slides"}</h1>
          <p className="muted">{gone || "Type the code shown on the TV."}</p>
          <JoinForm
            mode={mode}
            what="admin page"
            onJoined={(id) => {
              history.replaceState(null, "", `/admin?room=${id}`);
              setGone("");
              setRoomId(id);
            }}
          />
          <p className="muted a-small">
            No TV open yet? <a href="/tv" target="_blank" rel="noopener">Open the TV</a> first.
          </p>
        </div>
      </Shell>
    );
  if (!draft)
    return (
      <Shell>
        <p className="muted">Loading the room…</p>
      </Shell>
    );

  const d = draft;
  const online = tvOnline(tv.state, Date.now() + tv.skew);

  return (
    <Shell code={code}>
      <div className="a-top">
        <div>
          <h1>Slides for {PRACTICE.name}</h1>
          <p className="muted">Changes save as you go and reach the TV between slides.</p>
        </div>
        <div className="a-top-side">
          <p className={`a-tv${online ? " is-on" : ""}`}>
            <span className="dot" aria-hidden="true" /> {online ? "TV connected" : "TV not connected"}
          </p>
          <p className={`a-save a-save-${save}`} role="status" data-testid="save-state">
            {save === "saving" ? "Saving…" : save === "saved" ? "Saved" : save === "error" ? "Not saved" : "All changes saved"}
          </p>
          <a className="btn btn-secondary" href={`/remote?room=${roomId}`}>
            Open the remote
          </a>
        </div>
      </div>
      {mode === "local" && (
        <p className="note">
          <strong>One computer only</strong>
          The phone remote isn&apos;t set up on this server, so these changes reach the TV in this browser only.
        </p>
      )}
      {error && (
        <p className="note note-warn" role="alert">
          {error}
        </p>
      )}

      <div className="a-layout">
        <div className="a-preview-col">
          <section className="a-preview card" aria-labelledby="pv-h">
            <h2 id="pv-h">Preview</h2>
            <div className="a-stage">
              <Stage feed={show.feed} index={show.index} turn={show.turn} reviewTurn={show.reviewTurn} paused={show.paused} seconds={show.seconds} bookUrl={bookUrl} label={`Preview of the TV: ${show.current?.title ?? "nothing to show"}`} />
            </div>
            <div className="a-ctrl" role="group" aria-label="Preview controls">
              <button className="btn btn-secondary" onClick={() => show.dispatch({ action: "prev" })} aria-label="Back: previous slide in the preview">
                <span aria-hidden="true">◀</span> Back
              </button>
              <button className="btn btn-primary" onClick={() => show.dispatch({ action: show.paused ? "play" : "pause" })}>
                {show.paused ? "▶ Play" : "❚❚ Pause"}
              </button>
              <button className="btn btn-secondary" onClick={() => show.dispatch({ action: "next" })} aria-label="Next slide in the preview">
                Next <span aria-hidden="true">▶</span>
              </button>
              <span className="muted a-small" data-testid="preview-pos">
                {feed?.slides.length ? `${show.index + 1} of ${feed.slides.length} · ${show.current?.title}` : "Nothing to show: switch a slide on"}
              </span>
            </div>
            <p className="hint">The preview runs here only. Use the remote to move the TV.</p>
          </section>
        </div>

        <div className="a-main">
          <Slides content={d} change={change} />

          <section className="card a-sec" aria-labelledby="txt-h">
            <h2 id="txt-h">What the built-in slides say</h2>
            <div className="field">
              <label htmlFor="welcome">Welcome line</label>
              <input id="welcome" type="text" maxLength={LIMITS.welcomeLine} value={d.welcomeLine} onChange={(e) => change({ ...d, welcomeLine: e.target.value })} />
            </div>
            <fieldset className="field">
              <legend>Next free appointments (up to 3)</legend>
              <p className="hint">The demo makes up realistic times. A real practice would connect its booking system here.</p>
              {[0, 1, 2].map((i) => (
                <input
                  key={i}
                  type="text"
                  aria-label={`Service ${i + 1}`}
                  maxLength={LIMITS.service}
                  placeholder={i === 0 ? "e.g. Check-up and clean" : "Leave empty to hide"}
                  value={d.services[i] ?? ""}
                  onChange={(e) => {
                    const s = [...d.services];
                    while (s.length <= i) s.push("");
                    s[i] = e.target.value;
                    change({ ...d, services: s });
                  }}
                />
              ))}
            </fieldset>
            <fieldset className="field">
              <legend>Award and practice numbers</legend>
              <div className="a-two">
                <div className="field">
                  <label htmlFor="award-line">Small line</label>
                  <input id="award-line" type="text" maxLength={LIMITS.awardLine} value={d.awardLine} onChange={(e) => change({ ...d, awardLine: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="award-title">Headline</label>
                  <input id="award-title" type="text" maxLength={LIMITS.awardTitle} value={d.awardTitle} onChange={(e) => change({ ...d, awardTitle: e.target.value })} />
                </div>
              </div>
              {[0, 1, 2, 3].map((i) => (
                <div className="a-fig" key={i}>
                  <input type="text" aria-label={`Figure ${i + 1}`} maxLength={LIMITS.figureValue} placeholder="12" value={d.numbers[i]?.value ?? ""} onChange={(e) => change({ ...d, numbers: setAt(d.numbers, i, { value: e.target.value, label: d.numbers[i]?.label ?? "" }) })} />
                  <input type="text" aria-label={`What figure ${i + 1} means`} maxLength={LIMITS.figureLabel} placeholder="years in Harbourside" value={d.numbers[i]?.label ?? ""} onChange={(e) => change({ ...d, numbers: setAt(d.numbers, i, { value: d.numbers[i]?.value ?? "", label: e.target.value }) })} />
                </div>
              ))}
            </fieldset>
            <fieldset className="field">
              <legend>Patient reviews</legend>
              <p className="hint">One shows each time round. These are made-up samples, and the TV says so.</p>
              {d.reviews.map((r, i) => (
                <div className="a-review" key={i}>
                  <div className="field">
                    <label htmlFor={`rq-${i}`}>
                      Review {i + 1} <span className="muted">({r.quote.length}/{LIMITS.quote})</span>
                    </label>
                    <textarea id={`rq-${i}`} rows={2} maxLength={LIMITS.quote} value={r.quote} onChange={(e) => change({ ...d, reviews: d.reviews.map((x, j) => (j === i ? { ...x, quote: e.target.value } : x)) })} />
                  </div>
                  <div className="a-review-row">
                    <div className="field">
                      <label htmlFor={`rn-${i}`}>Name</label>
                      <input id={`rn-${i}`} type="text" maxLength={LIMITS.name} value={r.name} onChange={(e) => change({ ...d, reviews: d.reviews.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                    </div>
                    <div className="field">
                      <label htmlFor={`rs-${i}`}>Stars</label>
                      <select id={`rs-${i}`} value={r.stars} onChange={(e) => change({ ...d, reviews: d.reviews.map((x, j) => (j === i ? { ...x, stars: Number(e.target.value) } : x)) })}>
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button className="btn btn-quiet" onClick={() => change({ ...d, reviews: d.reviews.filter((_, j) => j !== i) }, true)} aria-label={`Remove review ${i + 1}`}>
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {d.reviews.length < LIMITS.reviews && (
                <button className="btn btn-secondary" onClick={() => change({ ...d, reviews: [...d.reviews, { quote: "", name: "", stars: 5 }] })}>
                  Add a review
                </button>
              )}
            </fieldset>
          </section>

          <section className="card a-sec" aria-labelledby="hours-h">
            <h2 id="hours-h">Opening hours</h2>
            <label className="check">
              <input type="checkbox" checked={d.blankOutsideHours} onChange={(e) => change({ ...d, blankOutsideHours: e.target.checked }, true)} />
              Blank the screen outside opening hours
            </label>
            <p className="hint">The TV checks its own clock, so this works offline too. Times are {PRACTICE.timeZone.replace("_", " ")} time.</p>
            <div className="a-hours">
              {DAYS.map((day) => {
                const h = d.hours[day];
                return (
                  <div className="a-day" key={day} role="group" aria-label={DAY_NAME[day]}>
                    <span className="a-dayname">{DAY_NAME[day]}</span>
                    <label className="check">
                      <input type="checkbox" checked={!!h} onChange={(e) => change({ ...d, hours: { ...d.hours, [day]: e.target.checked ? { open: "09:00", close: "17:00" } : null } }, true)} />
                      Open
                    </label>
                    <input type="time" aria-label={`${DAY_NAME[day]} opens`} disabled={!h} value={h?.open ?? ""} onChange={(e) => h && change({ ...d, hours: { ...d.hours, [day]: { ...h, open: e.target.value } } })} />
                    <input type="time" aria-label={`${DAY_NAME[day]} closes`} disabled={!h} value={h?.close ?? ""} onChange={(e) => h && change({ ...d, hours: { ...d.hours, [day]: { ...h, close: e.target.value } } })} />
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card a-sec" aria-labelledby="radio-h">
            <h2 id="radio-h">Radio: {STATION}</h2>
            <p className="hint">Royalty-free music bundled with Lobby, played quietly under the slides. It&apos;s off until switched on, here or from the remote.</p>
            <label className="check">
              <input type="checkbox" checked={d.radio.autoStart} onChange={(e) => change({ ...d, radio: { ...d.radio, autoStart: e.target.checked } }, true)} />
              Start the radio with the slideshow
            </label>
            <div className="field">
              <label htmlFor="vol">Starting volume ({d.radio.volume}%)</label>
              <input id="vol" type="range" min={0} max={100} step={5} value={d.radio.volume} onChange={(e) => change({ ...d, radio: { ...d.radio, volume: Number(e.target.value) } })} />
            </div>
            <details>
              <summary>The {TRACKS.length} tracks</summary>
              <ol className="a-tracks">
                {TRACKS.map((t) => (
                  <li key={t.src}>
                    {t.title} · {t.artist} · CC0 ·{" "}
                    <a href={t.source} target="_blank" rel="noopener">
                      source
                    </a>
                  </li>
                ))}
              </ol>
            </details>
          </section>

          <section className="card a-sec" aria-labelledby="time-h">
            <h2 id="time-h">Timing</h2>
            <div className="a-two">
              <div className="field">
                <label htmlFor="ps">Seconds per picture</label>
                <input id="ps" type="number" min={5} max={60} value={d.photoSeconds} onChange={(e) => change({ ...d, photoSeconds: Number(e.target.value) })} />
              </div>
              <div className="field">
                <label htmlFor="ss">Seconds per built-in slide</label>
                <input id="ss" type="number" min={5} max={60} value={d.slideSeconds} onChange={(e) => change({ ...d, slideSeconds: Number(e.target.value) })} />
              </div>
            </div>
          </section>

          <div className="a-reset">
            <button className="btn btn-secondary" onClick={() => window.confirm("Put back the demo's slides, text, hours and radio?") && change(normaliseContent(DEFAULT_CONTENT), true)}>
              Reset to the demo content
            </button>
          </div>
        </div>
      </div>
    </Shell>
  );
}

function setAt<T>(list: T[], i: number, v: T): T[] {
  const out = [...list];
  while (out.length <= i) out.push(v);
  out[i] = v;
  return out;
}

/** The running order: drag to reorder (or ↑ ↓), switch on and off, add and remove pictures. */
function Slides({ content: d, change }: { content: Content; change: (c: Content, now?: boolean) => void }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const [said, setSaid] = useState("");
  const move = (from: number, to: number) => {
    if (to < 0 || to >= d.slides.length || from === to) return;
    const s = [...d.slides];
    const [x] = s.splice(from, 1);
    s.splice(to, 0, x);
    change({ ...d, slides: s }, true);
    setSaid(`${slideTitle(x.id)} moved to position ${to + 1} of ${s.length}.`);
  };
  const library = unusedPhotos(d);
  return (
    <section className="card a-sec" aria-labelledby="sl-h">
      <h2 id="sl-h">Slides, in order</h2>
      <p className="hint">Drag to reorder, or use the arrows. Switched-off slides stay here but don&apos;t show.</p>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      <ol className="a-slides" data-testid="slide-list">
        {d.slides.map((s, i) => {
          const kind = slideKind(s.id);
          const title = slideTitle(s.id);
          return (
            <li
              key={s.id}
              className={`a-slide${s.on ? "" : " is-off"}${dragging === s.id ? " is-dragging" : ""}`}
              draggable
              data-slide={s.id}
              onDragStart={(e) => {
                dragRef.current = s.id;
                setDragging(s.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", s.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                const id = dragRef.current; // not the state: dragover can come before the re-render
                if (!id || id === s.id) return;
                const from = d.slides.findIndex((x) => x.id === id);
                if (from >= 0) move(from, i);
              }}
              onDrop={(e) => e.preventDefault()}
              onDragEnd={() => {
                dragRef.current = null;
                setDragging(null);
              }}
            >
              <span className="a-grip" aria-hidden="true">
                ⠿
              </span>
              {kind === "photo" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="a-thumb" src={photoThumb(s.id)} alt="" draggable={false} />
              ) : (
                <span className={`a-thumb r-thumb-${kind}`} aria-hidden="true">
                  {title}
                </span>
              )}
              <div className="a-slide-text">
                <span className="a-slide-title">{title}</span>
                <span className="muted a-small">{kind === "photo" ? "Picture" : BUILT_IN_HELP[kind as keyof typeof BUILT_IN_HELP]}</span>
              </div>
              <div className="a-slide-acts">
                <button className="btn btn-secondary a-icon" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${title} up`}>
                  ↑
                </button>
                <button className="btn btn-secondary a-icon" disabled={i === d.slides.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${title} down`}>
                  ↓
                </button>
                <label className="a-switch">
                  <input type="checkbox" checked={s.on} onChange={(e) => change({ ...d, slides: d.slides.map((x) => (x.id === s.id ? { ...x, on: e.target.checked } : x)) }, true)} />
                  <span>{s.on ? "On" : "Off"}</span>
                  <span className="sr-only"> {title}</span>
                </label>
                {kind === "photo" && (
                  <button className="btn btn-quiet" onClick={() => change({ ...d, slides: d.slides.filter((x) => x.id !== s.id) }, true)} aria-label={`Remove ${title}`}>
                    Remove
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <h3 className="a-h3">Add a picture</h3>
      {library.length ? (
        <ul className="a-library">
          {library.map((p) => (
            <li key={p.id}>
              <button className="a-pic" onClick={() => change({ ...d, slides: [...d.slides, { id: p.id, on: true }] }, true)} disabled={d.slides.length >= LIMITS.slides}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoThumb(p.id)} alt="" loading="lazy" />
                <span>
                  <span className="sr-only">Add </span>
                  {p.title}
                </span>
                <span className="a-plus" aria-hidden="true">
                  +
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">Every picture in the library is in the slideshow.</p>
      )}
      <p className="hint">
        Free-licence photos (CC0), credited on the <a href="/credits">credits page</a>. The public demo doesn&apos;t take uploads.
      </p>
    </section>
  );
}

function Shell({ children, code }: { children: React.ReactNode; code?: string }) {
  return (
    <main className="admin">
      <BackToPortfolio />
      <header className="a-head">
        <a href="/" className="r-brand" aria-label="Lobby home">
          <LobbyWordmark />
        </a>
        <span className="a-head-side">
          Admin
          {code && (
            <span className="r-code" data-testid="room-code">
              <span className="sr-only">Room code </span>
              {formatCode(code)}
            </span>
          )}
        </span>
      </header>
      {children}
    </main>
  );
}
