/**
 * Rooms: random, short codes that are easy to read, expire after 2 hours idle, and rate-limited.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CODE, ROOM_ID, ROOM_TTL_S, formatCode, isRoomId, newCode, newRoomId, normaliseCode, roomExpired } from "../core/rooms.ts";
import { LIMITS, MemoryCounter, retryAfter, windowKey } from "../core/ratelimit.ts";
import { MemoryStore } from "../lib/store.ts";
import { RoomError, createRoom, findByCode, limitPoll, readRoom, remotePoll, saveContent, sendCommand, tvPoll } from "../lib/rooms.ts";
import { DEFAULT_CONTENT } from "../core/content.ts";
import type { TvState } from "../core/remote.ts";

const state: TvState = { slideId: "welcome", paused: false, blank: false, radio: "off", volume: 40, track: null, at: 0 };
function clock(start = Date.UTC(2026, 11, 4, 12)) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}
async function rejects(p: Promise<unknown>, status: number) {
  await assert.rejects(p, (e: unknown) => e instanceof RoomError && e.status === status);
}

test("room ids and codes are random, the right shape, and codes avoid look-alike characters", () => {
  const ids = new Set(Array.from({ length: 200 }, () => newRoomId()));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.ok(ROOM_ID.test(id) && isRoomId(id));
  for (let i = 0; i < 200; i++) assert.match(newCode(), CODE);
  assert.doesNotMatch(Array.from({ length: 300 }, () => newCode()).join(""), /[01OIL]/);
  assert.equal(isRoomId("../../etc/passwd"), false);
});

test("typed codes are forgiving about case, spaces and dashes", () => {
  assert.equal(normaliseCode("k7p-4qx"), "K7P4QX");
  assert.equal(normaliseCode(" K7P 4QX "), "K7P4QX");
  assert.equal(normaliseCode("K7P4Q"), null);
  assert.equal(normaliseCode("K0P4QX"), null, "0 isn't in the alphabet");
  assert.equal(normaliseCode(42), null);
  assert.equal(formatCode("K7P4QX"), "K7P 4QX");
});

test("a room expires after 2 hours idle; using the remote keeps it alive, the TV alone doesn't", async () => {
  const c = clock();
  const store = new MemoryStore(c.now);
  const room = await createRoom(store, "1.1.1.1", c.now());
  assert.equal((await readRoom(store, room.id)).code, room.code);

  c.advance(90 * 60_000);
  await tvPoll(store, room.id, state); // the TV asking doesn't count as use
  await sendCommand(store, room.id, { action: "next" }, c.now()); // the remote does
  c.advance(90 * 60_000); // 3 hours after creation, 1.5 after the last press
  assert.equal((await readRoom(store, room.id)).version, 1);
  assert.equal(await findByCode(store, room.code, "1.1.1.1", c.now()), room.id, "the code still works too");

  c.advance(ROOM_TTL_S * 1000 - 1);
  await tvPoll(store, room.id, state);
  c.advance(2);
  await rejects(readRoom(store, room.id), 404);
  await rejects(tvPoll(store, room.id, state), 404);
  await rejects(findByCode(store, room.code, "1.1.1.1", c.now()), 404);
  assert.equal(roomExpired(0, ROOM_TTL_S * 1000), true);
  assert.equal(roomExpired(0, ROOM_TTL_S * 1000 - 1), false);
});

test("each visitor gets their own room; rooms don't see each other's presses or content", async () => {
  const c = clock();
  const store = new MemoryStore(c.now);
  const a = await createRoom(store, "1.1.1.1", c.now());
  const b = await createRoom(store, "2.2.2.2", c.now());
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.code, b.code);
  await sendCommand(store, a.id, { action: "next" }, c.now());
  await saveContent(store, a.id, { ...DEFAULT_CONTENT, welcomeLine: "Only in A" }, c.now());
  assert.equal((await tvPoll(store, a.id, state)).cmds.length, 1);
  assert.equal((await tvPoll(store, b.id, state)).cmds.length, 0);
  assert.equal((await readRoom(store, b.id)).content.welcomeLine, DEFAULT_CONTENT.welcomeLine);
  assert.equal((await readRoom(store, a.id)).version, 2);
});

test("the TV's state is stored only while the remote is open, and the remote wakes the TV up", async () => {
  const c = clock();
  const store = new MemoryStore(c.now);
  const r = await createRoom(store, "1.1.1.1", c.now());
  assert.equal((await tvPoll(store, r.id, { ...state, at: c.now() })).awake, false);
  assert.equal((await remotePoll(store, r.id, { wake: false, touch: false })).state, null);
  await remotePoll(store, r.id, { wake: true, touch: false });
  const p = await tvPoll(store, r.id, { ...state, slideId: "review", at: c.now() });
  assert.equal(p.awake, true);
  assert.equal((await remotePoll(store, r.id, { wake: true, touch: false })).state?.slideId, "review");
  c.advance(25_000); // the remote closed 25s ago
  assert.equal((await tvPoll(store, r.id, state)).awake, false);
});

test("rate limits: new rooms and typed codes per visitor, presses and saves per room", async () => {
  const c = clock();
  const store = new MemoryStore(c.now);
  for (let i = 0; i < LIMITS.createRoom.max; i++) await createRoom(store, "9.9.9.9", c.now());
  await assert.rejects(createRoom(store, "9.9.9.9", c.now()), (e: unknown) => e instanceof RoomError && e.status === 429 && (e.retryAfter ?? 0) > 0);
  await createRoom(store, "8.8.8.8", c.now()); // someone else is fine
  c.advance(LIMITS.createRoom.windowS * 1000);
  await createRoom(store, "9.9.9.9", c.now()); // and the window passes

  for (let i = 0; i < LIMITS.pair.max; i++) await rejects(findByCode(store, "ZZZZZZ", "7.7.7.7", c.now()), 404);
  await rejects(findByCode(store, "ZZZZZZ", "7.7.7.7", c.now()), 429);

  const r = await createRoom(store, "6.6.6.6", c.now());
  for (let i = 0; i < LIMITS.command.max; i++) await sendCommand(store, r.id, { action: "next" }, c.now());
  await rejects(sendCommand(store, r.id, { action: "next" }, c.now()), 429);
  for (let i = 0; i < LIMITS.save.max; i++) await saveContent(store, r.id, DEFAULT_CONTENT, c.now());
  await rejects(saveContent(store, r.id, DEFAULT_CONTENT, c.now()), 429);

  for (let i = 0; i < LIMITS.poll.max; i++) limitPoll("pollroom", 5_000_000);
  assert.throws(() => limitPoll("pollroom", 5_000_000), (e: unknown) => e instanceof RoomError && e.status === 429);
});

test("rate-limit windows and counters", () => {
  assert.equal(windowKey("pair", "ip", 0), windowKey("pair", "ip", LIMITS.pair.windowS * 1000 - 1));
  assert.notEqual(windowKey("pair", "ip", 0), windowKey("pair", "ip", LIMITS.pair.windowS * 1000));
  assert.equal(retryAfter("command", 0), 60);
  assert.equal(retryAfter("command", 59_000), 1);
  const m = new MemoryCounter();
  assert.equal(m.hit("k", 60, 0), 1);
  assert.equal(m.hit("k", 60, 1000), 2);
  assert.equal(m.hit("k", 60, 61_000), 1);
});

test("a room that doesn't exist, or a bad id, is a 404 everywhere", async () => {
  const store = new MemoryStore();
  await rejects(readRoom(store, "nope"), 404);
  await rejects(readRoom(store, "abcdefghijkmnopqrstu"), 404);
  await rejects(sendCommand(store, "abcdefghijkmnopqrstu", { action: "next" }, 0), 404);
  await rejects(saveContent(store, "abcdefghijkmnopqrstu", {}, 0), 404);
  await rejects(remotePoll(store, "x", { wake: true, touch: true }), 404);
});
