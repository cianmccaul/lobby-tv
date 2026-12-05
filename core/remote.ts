import { clampVolume, isRadioStatus, stepVolume, type RadioStatus } from "./radio.ts";

/**
 * The phone remote. The remote sends commands; the TV takes the ones it hasn't run yet, runs them in order through
 * applyCommand, and says what it's showing (TvState). Pure, unit-tested (tests/remote.test.ts). Carried by Redis
 * between devices (lib/rooms.ts) or by a BroadcastChannel between tabs on one computer (components/link.ts).
 */
export const ACTIONS = ["next", "prev", "pause", "play", "show", "radio-on", "radio-off", "vol-up", "vol-down", "volume"] as const;
export type Action = (typeof ACTIONS)[number];
export type CommandInput = { action: Action; slideId?: string; value?: number };
export type Command = CommandInput & { seq: number };

const SLIDE_ID = /^[a-z0-9-]{1,40}$/;

/** A command from the outside world, checked; null for anything odd. */
export function parseCommand(v: unknown): CommandInput | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const action = o.action;
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) return null;
  if (action === "show") return typeof o.slideId === "string" && SLIDE_ID.test(o.slideId) ? { action, slideId: o.slideId } : null;
  if (action === "volume") return typeof o.value === "number" && Number.isFinite(o.value) ? { action, value: clampVolume(o.value) } : null;
  return { action: action as Action };
}

/** Commands kept for the TV: the last few, for a couple of minutes, so quick double taps aren't lost between asks. */
export const KEEP_COMMANDS = 10;
export const KEEP_COMMAND_MS = 2 * 60_000;

/** Adds a command with a sequence number above every earlier one (clock-based, but never going backwards). */
export function appendCommand(list: Command[], input: CommandInput, now: number): { list: Command[]; cmd: Command } {
  const last = list.reduce((m, c) => Math.max(m, c.seq), 0);
  const cmd: Command = { ...input, seq: Math.max(now, last + 1) };
  const kept = [...list.filter((c) => now - c.seq < KEEP_COMMAND_MS), cmd].slice(-KEEP_COMMANDS);
  return { list: kept, cmd };
}

/**
 * Which commands the TV should run now. `lastSeq` null means the TV has just opened: anything already waiting was
 * meant for an earlier page, so it's skipped and only newer commands run.
 */
export function commandsAfter(list: Command[], lastSeq: number | null): { run: Command[]; lastSeq: number } {
  const sorted = [...list].sort((a, b) => a.seq - b.seq);
  const top = sorted.length ? sorted[sorted.length - 1].seq : 0;
  if (lastSeq === null) return { run: [], lastSeq: top };
  return { run: sorted.filter((c) => c.seq > lastSeq), lastSeq: Math.max(lastSeq, top) };
}

/** What the TV's slideshow is doing, as far as commands are concerned. */
export type Player = { index: number; paused: boolean; radioOn: boolean; volume: number };

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** One command applied to the slideshow. Show holds the chosen slide (paused) until Play, or 15 minutes. */
export function applyCommand(p: Player, cmd: CommandInput, slideIds: string[]): Player {
  const n = slideIds.length;
  switch (cmd.action) {
    case "next":
      return n ? { ...p, index: mod(p.index + 1, n) } : p;
    case "prev":
      return n ? { ...p, index: mod(p.index - 1, n) } : p;
    case "pause":
      return { ...p, paused: true };
    case "play":
      return { ...p, paused: false };
    case "show": {
      const i = slideIds.indexOf(cmd.slideId ?? "");
      return i >= 0 ? { ...p, index: i, paused: true } : p;
    }
    case "radio-on":
      return { ...p, radioOn: true };
    case "radio-off":
      return { ...p, radioOn: false };
    case "vol-up":
      return { ...p, volume: stepVolume(p.volume, 1) };
    case "vol-down":
      return { ...p, volume: stepVolume(p.volume, -1) };
    case "volume":
      return { ...p, volume: clampVolume(cmd.value ?? p.volume) };
  }
}

/** Paused by the remote or the OK key: carries on by itself after this long, so nobody leaves it stuck. */
export const AUTO_RESUME_MS = 15 * 60_000;

/** What the TV reports. `at` is the server's clock when it was stored (or the tab's, on one computer). */
export type TvState = { slideId: string | null; paused: boolean; blank: boolean; radio: RadioStatus; volume: number; track: string | null; at: number };

/** The TV's report from its query string, checked. */
export function parseTvState(q: URLSearchParams, at: number): TvState {
  const slide = q.get("at");
  const track = q.get("track");
  return {
    slideId: slide && SLIDE_ID.test(slide) ? slide : null,
    paused: q.get("paused") === "1",
    blank: q.get("blank") === "1",
    radio: isRadioStatus(q.get("radio")) ? (q.get("radio") as RadioStatus) : "off",
    volume: clampVolume(Number(q.get("vol") ?? 30)),
    track: track ? track.slice(0, 80) : null,
    at,
  };
}

// ---------------------------------------------------------------- how often to ask

/** The TV asks this often while someone has the remote open… */
export const FAST_MS = 400;
/** …this often for a while after it opens or after the remote was last used (someone's probably about to pair)… */
export const WARM_MS = 2000;
export const WARM_FOR_MS = 10 * 60_000;
/** …and this often otherwise, so an unattended TV costs almost nothing. */
export const IDLE_MS = 15_000;
/** The remote asks for the TV's state this often while it's on screen. */
export const REMOTE_POLL_MS = 700;
/** The remote marks itself "open" for this long each time it asks. */
export const AWAKE_S = 20;

export function tvPollDelay(o: { awake: boolean; sinceActiveMs: number }): number {
  if (o.awake) return FAST_MS;
  return o.sinceActiveMs < WARM_FOR_MS ? WARM_MS : IDLE_MS;
}

/** The TV counts as connected if it reported within this long (it reports every 0.4s while the remote is open). */
export const ONLINE_MS = 6000;
export const tvOnline = (s: TvState | null, now: number) => !!s && now - s.at < ONLINE_MS;

/**
 * What the remote shows straight after a press, before the TV confirms: the press applied to the last reported
 * state. Once the TV reports after the press, its own state wins.
 */
export function predict(state: TvState | null, pressed: { cmd: CommandInput; at: number } | null, slideIds: string[]): { slideId: string | null; paused: boolean; volume: number | null; radioOn: boolean | null } {
  const base = { slideId: state?.slideId ?? null, paused: !!state?.paused, volume: state ? state.volume : null, radioOn: state ? state.radio !== "off" : null };
  if (!pressed || (state && state.at >= pressed.at)) return base;
  const from: Player = { index: Math.max(0, slideIds.indexOf(base.slideId ?? "")), paused: base.paused, radioOn: !!base.radioOn, volume: base.volume ?? 30 };
  const p = applyCommand(from, pressed.cmd, slideIds);
  const a = pressed.cmd.action;
  return {
    slideId: base.slideId === null && a !== "show" ? null : (slideIds[p.index] ?? base.slideId),
    paused: p.paused,
    volume: a.startsWith("vol") ? p.volume : base.volume,
    radioOn: a === "radio-on" || a === "radio-off" ? p.radioOn : base.radioOn,
  };
}
