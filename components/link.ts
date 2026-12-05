"use client";

import { DEFAULT_CONTENT, normaliseContent, publicFeed, type Content, type Feed } from "@/core/content";
import { appendCommand, type Command, type CommandInput, type TvState } from "@/core/remote";
import { newCode, newRoomId, roomExpired } from "@/core/rooms";

/**
 * How the TV, the remote and the admin page reach each other.
 * - shared: this server has Upstash Redis, so rooms live there and a phone can be the remote (HTTP polling).
 * - local: no Redis, so the room lives in this browser (localStorage) and the remote works in another tab on the
 *   same computer, over a BroadcastChannel. The UI says so.
 */
export type Mode = "shared" | "local";
export type Status = { shared: boolean; build: string };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch(path, {
    cache: "no-store",
    ...init,
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((j as { error?: string }).error || "Something went wrong. Try again.", r.status);
  return j as T;
}

export async function getStatus(): Promise<Status | null> {
  try {
    return await call<Status>("/api/status");
  } catch {
    return null;
  }
}

export async function getWeather(): Promise<string | null> {
  try {
    return (await call<{ line: string | null }>("/api/weather")).line;
  } catch {
    return null;
  }
}

export type RoomInfo = { id: string; code: string };
export type RoomData = { code: string; version: number; content: Content };

export const api = {
  createRoom: () => call<RoomInfo & { version: number; content: Content }>("/api/rooms", { method: "POST" }),
  pair: (code: string) => call<{ id: string }>("/api/pair", { method: "POST", json: { code } }),
  room: (id: string, touch = false) => call<RoomData>(`/api/rooms/${id}${touch ? "?touch=1" : ""}`),
  save: (id: string, content: Content) => call<{ version: number; content: Content }>(`/api/rooms/${id}`, { method: "PUT", json: { content } }),
  feed: (id: string) => call<Feed>(`/api/rooms/${id}/feed`),
  tvPoll: (id: string, s: Omit<TvState, "at">) => {
    const q = new URLSearchParams({ at: s.slideId ?? "", paused: s.paused ? "1" : "0", blank: s.blank ? "1" : "0", radio: s.radio, vol: String(s.volume), track: s.track ?? "" });
    return call<{ version: number; cmds: Command[]; awake: boolean; now: number }>(`/api/rooms/${id}/tv?${q}`);
  },
  remotePoll: (id: string, o: { wake: boolean; touch: boolean }) =>
    call<{ version: number; state: TvState | null; now: number }>(`/api/rooms/${id}/remote?wake=${o.wake ? 1 : 0}&touch=${o.touch ? 1 : 0}`),
  command: (id: string, cmd: CommandInput) => call<{ seq: number; now: number }>(`/api/rooms/${id}/remote`, { method: "POST", json: cmd }),
};

// ---------------------------------------------------------------- rooms kept in this browser (no Redis)

type LocalRoom = { code: string; version: number; content: Content; lastActive: number };
const roomKey = (id: string) => `lobby:local-room:${id}`;
const CODES = "lobby:local-codes";

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

export const localRooms = {
  create(): RoomInfo {
    const id = newRoomId();
    const code = newCode();
    write(roomKey(id), { code, version: 1, content: normaliseContent(DEFAULT_CONTENT), lastActive: Date.now() } satisfies LocalRoom);
    write(CODES, { ...(read<Record<string, string>>(CODES) ?? {}), [code]: id });
    return { id, code };
  },
  /** The room, unless it's been idle for 2 hours (then it's gone, like a shared one). */
  get(id: string): RoomData | null {
    const r = read<LocalRoom>(roomKey(id));
    if (!r) return null;
    if (roomExpired(r.lastActive, Date.now())) {
      localStorage.removeItem(roomKey(id));
      return null;
    }
    return { code: r.code, version: r.version, content: normaliseContent(r.content) };
  },
  byCode(code: string): string | null {
    const id = read<Record<string, string>>(CODES)?.[code];
    return id && this.get(id) ? id : null;
  },
  touch(id: string) {
    const r = read<LocalRoom>(roomKey(id));
    if (r) write(roomKey(id), { ...r, lastActive: Date.now() });
  },
  save(id: string, content: Content): { version: number; content: Content } | null {
    const r = read<LocalRoom>(roomKey(id));
    if (!r) return null;
    const clean = normaliseContent(content);
    const version = r.version + 1;
    write(roomKey(id), { ...r, version, content: clean, lastActive: Date.now() });
    return { version, content: clean };
  },
};

/** Messages between tabs on one computer. */
export type Msg =
  | { t: "cmd"; cmd: Command }
  | { t: "state"; state: TvState }
  | { t: "hello" } // the remote is open: TV, say what you're showing
  | { t: "content"; version: number };

export function channel(id: string): BroadcastChannel | null {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(`lobby:${id}`);
}

/** A command sent over the tab channel, numbered like the server does. */
let lastLocal: Command[] = [];
export function localCommand(ch: BroadcastChannel, input: CommandInput): Command {
  const { list, cmd } = appendCommand(lastLocal, input, Date.now());
  lastLocal = list;
  ch.postMessage({ t: "cmd", cmd } satisfies Msg);
  return cmd;
}

/** The feed for a room kept in this browser: the same whitelist as the server's (core/content.ts). */
export function localFeed(room: RoomData, weather: string | null): Feed {
  return publicFeed({ content: room.content, version: room.version, now: new Date(), weather });
}
