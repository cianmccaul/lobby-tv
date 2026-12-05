import { DEFAULT_CONTENT, normaliseContent, type Content } from "../core/content.ts";
import { LIMITS, MemoryCounter, retryAfter, windowKey, type Bucket } from "../core/ratelimit.ts";
import { AWAKE_S, appendCommand, type Command, type CommandInput, type TvState } from "../core/remote.ts";
import { ROOM_TTL_S, isRoomId, newCode, newRoomId, normaliseCode } from "../core/rooms.ts";
import type { Store } from "./store.ts";

/**
 * Rooms in the store (core/rooms.ts has the rules). Every key carries the room's 2-hour idle expiry; using the remote
 * or the admin page pushes it back ("touch"), the TV alone doesn't, so a forgotten TV tab doesn't keep a room alive.
 *
 *   lobby:room:<id>   { code, created, content }        the room's slides and settings
 *   lobby:meta:<id>   { v, code }                       content version, asked by the TV in the same call as below
 *   lobby:code:<code> id                                 the short code typed on a phone
 *   lobby:cmds:<id>   Command[]                          the last few remote presses
 *   lobby:state:<id>  TvState                            what the TV says it's showing (only while the remote is open)
 *   lobby:awake:<id>  1                                  set while the remote is open: the TV asks every 0.5s
 */
const K = {
  room: (id: string) => `lobby:room:${id}`,
  meta: (id: string) => `lobby:meta:${id}`,
  code: (code: string) => `lobby:code:${code}`,
  cmds: (id: string) => `lobby:cmds:${id}`,
  state: (id: string) => `lobby:state:${id}`,
  awake: (id: string) => `lobby:awake:${id}`,
};
type RoomDoc = { code: string; created: number; content: Content };
type Meta = { v: number; code: string };

export class RoomError extends Error {
  status: number;
  retryAfter?: number;
  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
const gone = () => new RoomError("This room has expired. Open the TV again for a new one.", 404);

/** Counted in the store (shared by every server instance). */
async function limit(store: Store, bucket: Bucket, who: string, now: number) {
  const n = await store.incr(windowKey(bucket, who, now), LIMITS[bucket].windowS);
  if (n > LIMITS[bucket].max) throw new RoomError("Too many tries. Wait a minute and try again.", 429, retryAfter(bucket, now));
}
/** Counted in memory (per instance): the TV and remote ask so often that a store call each time would double the cost. */
const pollCounter = new MemoryCounter();
export function limitPoll(id: string, now: number) {
  if (pollCounter.hit(windowKey("poll", id, now), LIMITS.poll.windowS, now) > LIMITS.poll.max) throw new RoomError("Too many requests.", 429, retryAfter("poll", now));
}

const allKeys = (id: string, code: string) => [K.room(id), K.meta(id), K.code(code), K.cmds(id)];
async function touch(store: Store, id: string, code: string) {
  await store.expire(allKeys(id, code), ROOM_TTL_S);
}
async function meta(store: Store, id: string): Promise<Meta> {
  if (!isRoomId(id)) throw gone();
  const m = await store.get<Meta>(K.meta(id));
  if (!m) throw gone();
  return m;
}

export async function createRoom(store: Store, ip: string, now: number) {
  await limit(store, "createRoom", ip, now);
  const id = newRoomId();
  let code = "";
  for (let i = 0; i < 6 && !code; i++) {
    const c = newCode();
    if (await store.set(K.code(c), id, { ex: ROOM_TTL_S, nx: true })) code = c;
  }
  if (!code) throw new RoomError("Couldn't make a room just now. Try again.", 503);
  const content = normaliseContent(DEFAULT_CONTENT);
  await Promise.all([
    store.set(K.room(id), { code, created: now, content } satisfies RoomDoc, { ex: ROOM_TTL_S }),
    store.set(K.meta(id), { v: 1, code } satisfies Meta, { ex: ROOM_TTL_S }),
  ]);
  return { id, code, version: 1, content };
}

/** A typed code's room, or a 404. Limited per visitor so codes can't be guessed quickly. */
export async function findByCode(store: Store, raw: unknown, ip: string, now: number): Promise<string> {
  await limit(store, "pair", ip, now);
  const code = normaliseCode(raw);
  const id = code ? await store.get<string>(K.code(code)) : null;
  if (!code || !id) throw new RoomError("No TV has that code right now. Check the code on the TV.", 404);
  await touch(store, id, code);
  return id;
}

export async function readRoom(store: Store, id: string, opts: { touch?: boolean } = {}) {
  const m = await meta(store, id);
  const doc = await store.get<RoomDoc>(K.room(id));
  if (!doc) throw gone();
  if (opts.touch) await touch(store, id, m.code);
  return { code: m.code, version: m.v, content: normaliseContent(doc.content) };
}

export async function saveContent(store: Store, id: string, content: unknown, now: number) {
  const m = await meta(store, id);
  await limit(store, "save", id, now);
  const doc = await store.get<RoomDoc>(K.room(id));
  if (!doc) throw gone();
  const clean = normaliseContent(content);
  const v = m.v + 1;
  await Promise.all([
    store.set(K.room(id), { ...doc, content: clean } satisfies RoomDoc, { ex: ROOM_TTL_S }),
    store.set(K.meta(id), { v, code: m.code } satisfies Meta, { ex: ROOM_TTL_S }),
    store.expire([K.code(m.code), K.cmds(id)], ROOM_TTL_S),
  ]);
  return { version: v, content: clean };
}

/**
 * The TV's ask: the content version, the remote's latest presses and whether the remote is open, in one store call.
 * Only while the remote is open does it store what the TV is showing (nobody else reads it).
 */
export async function tvPoll(store: Store, id: string, state: TvState) {
  if (!isRoomId(id)) throw gone();
  const [m, cmds, awake] = await store.mget<[Meta | null, Command[] | null, number | null]>(K.meta(id), K.cmds(id), K.awake(id));
  if (!m) throw gone();
  if (awake) await store.set(K.state(id), state, { ex: 60 });
  return { version: m.v, cmds: cmds ?? [], awake: !!awake };
}

/** The remote's ask: what the TV is showing. `wake` keeps the TV asking quickly; `touch` keeps the room alive. */
export async function remotePoll(store: Store, id: string, o: { wake: boolean; touch: boolean }) {
  if (!isRoomId(id)) throw gone();
  const [m, state] = await store.mget<[Meta | null, TvState | null]>(K.meta(id), K.state(id));
  if (!m) throw gone();
  await Promise.all([o.wake ? store.set(K.awake(id), 1, { ex: AWAKE_S }) : null, o.touch ? touch(store, id, m.code) : null]);
  return { version: m.v, state: state ?? null };
}

export async function sendCommand(store: Store, id: string, input: CommandInput, now: number): Promise<Command> {
  const m = await meta(store, id);
  await limit(store, "command", id, now);
  const list = (await store.get<Command[]>(K.cmds(id))) ?? [];
  const { list: next, cmd } = appendCommand(list, input, now);
  await Promise.all([store.set(K.cmds(id), next, { ex: ROOM_TTL_S }), store.set(K.awake(id), 1, { ex: AWAKE_S }), touch(store, id, m.code)]);
  return cmd;
}
