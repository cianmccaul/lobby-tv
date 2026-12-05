/**
 * The TV's feed is a whitelist: whatever is stored or sent in, only the listed keys reach the screen.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONTENT, FEED_KEYS, normaliseContent, publicFeed, isStale, STALE_MS, unusedPhotos, type Feed } from "../core/content.ts";
import { PHOTOS } from "../core/photos.ts";

const now = new Date("2026-12-04T15:30:00Z"); // Fri 4 Dec, 15:30 in Dublin
const feed = (content: unknown = DEFAULT_CONTENT, extra: Partial<{ weather: string | null; now: Date }> = {}) =>
  publicFeed({ content: normaliseContent(content), version: 3, now: extra.now ?? now, weather: extra.weather === undefined ? "9° · light rain" : extra.weather });

function onlyKeys(f: Feed) {
  const only = (o: object | null, keys: readonly string[], where: string) => o && assert.deepEqual(Object.keys(o).filter((k) => !keys.includes(k)), [], `unexpected key in ${where}`);
  only(f, FEED_KEYS.feed, "feed");
  f.slides.forEach((s) => only(s, FEED_KEYS.slide, "slide"));
  only(f.welcome, FEED_KEYS.welcome, "welcome");
  only(f.award, FEED_KEYS.award, "award");
  f.next.forEach((n) => only(n, FEED_KEYS.next, "next"));
  f.numbers.forEach((n) => only(n, FEED_KEYS.number, "numbers"));
  f.reviews.forEach((r) => only(r, FEED_KEYS.review, "reviews"));
  only(f.hours, FEED_KEYS.hours, "hours");
  if (f.hours) Object.values(f.hours).forEach((h) => only(h, FEED_KEYS.span, "hours span"));
  only(f.radio, FEED_KEYS.radio, "radio");
  f.radio.tracks.forEach((t) => only(t, FEED_KEYS.track, "track"));
}

test("the TV's feed holds only whitelisted keys, at every level, whatever was smuggled in", () => {
  const sneaky = {
    ...DEFAULT_CONTENT,
    adminNote: "door code 4471",
    roomCode: "K7P4QX",
    slides: [{ id: "welcome", on: true, secret: 1 }, { id: "sunset-shore", on: true, uploadedBy: "someone@example.com" }, { id: "next", on: true }, { id: "numbers", on: true }, { id: "review", on: true }],
    numbers: [{ value: "1", label: "x", revenue: 5000 }],
    reviews: [{ quote: "q", name: "n", stars: 5, email: "patient@example.com", phone: "0871234567" }],
    hours: { ...DEFAULT_CONTENT.hours, mon: { open: "08:00", close: "18:00", staff: "Dr. X" } },
    blankOutsideHours: true,
    radio: { autoStart: true, volume: 40, streamUrl: "https://real-station.example/live" },
  };
  const f = feed(sneaky);
  onlyKeys(f);
  assert.ok(f.hours, "hours present when blank-outside-hours is on");
  assert.doesNotMatch(JSON.stringify(f), /4471|K7P4QX|example\.com|0871234567|revenue|Dr\. X|real-station|secret|uploadedBy/);
});

test("the default demo feed passes the whitelist too, and has every kind of slide", () => {
  const f = feed();
  onlyKeys(f);
  assert.deepEqual([...new Set(f.slides.map((s) => s.kind))].sort(), ["next", "numbers", "photo", "review", "welcome"]);
  assert.equal(f.radio.station, "Lobby FM (demo)");
  assert.ok(f.radio.tracks.length >= 3 && f.radio.tracks.length <= 5);
  assert.ok(f.radio.tracks.every((t) => t.src.startsWith("/radio/")), "radio plays only bundled tracks");
});

test("slides come in the owner's order; switched-off and unknown slides are left out", () => {
  const f = feed({ ...DEFAULT_CONTENT, slides: [{ id: "review", on: true }, { id: "night-sky", on: true }, { id: "welcome", on: false }, { id: "nope", on: true }, { id: "../etc", on: true }] });
  assert.deepEqual(f.slides.map((s) => s.id), ["review", "night-sky"]);
  assert.equal(f.slides[1].img, "/photos/night-sky.jpg");
  assert.equal(f.slides[1].thumb, "/photos/thumbs/night-sky.jpg");
});

test("built-in slides with nothing to say are left out", () => {
  const f = feed({ ...DEFAULT_CONTENT, services: [], numbers: [], reviews: [] });
  assert.deepEqual(f.slides.map((s) => s.kind).filter((k) => k !== "photo"), ["welcome"]);
});

test("seconds: pictures and built-in slides each have their own", () => {
  const f = feed({ ...DEFAULT_CONTENT, photoSeconds: 7, slideSeconds: 15 });
  for (const s of f.slides) assert.equal(s.seconds, s.kind === "photo" ? 7 : 15);
});

test("content is normalised: each built-in once, pictures once, text capped, odd values fall back", () => {
  const c = normaliseContent({
    slides: [{ id: "welcome", on: true }, { id: "welcome", on: false }, { id: "night-sky" }, { id: "night-sky" }],
    welcomeLine: "  " + "a".repeat(300),
    services: ["One", "", "Two", "Three", "Four"],
    reviews: [{ quote: "Good", name: "A", stars: 9 }],
    photoSeconds: 999,
    slideSeconds: "x",
    radio: { volume: -5 },
  });
  assert.deepEqual(c.slides.map((s) => s.id), ["welcome", "night-sky", "next", "numbers", "review"]);
  assert.equal(c.slides.find((s) => s.id === "next")?.on, false, "a missing built-in comes back switched off");
  assert.equal(c.welcomeLine.length, 120);
  assert.deepEqual(c.services, ["One", "Two", "Three"]);
  assert.equal(c.reviews[0].stars, 5);
  assert.equal(c.photoSeconds, 60);
  assert.equal(c.slideSeconds, DEFAULT_CONTENT.slideSeconds);
  assert.equal(c.radio.volume, 0);
  assert.equal(c.radio.autoStart, false, "the radio is off until switched on");
  assert.deepEqual(normaliseContent(null), normaliseContent(DEFAULT_CONTENT));
});

test("the picture library: every photo has a credit and a file; unused ones are offered", () => {
  assert.ok(PHOTOS.length >= 8 && PHOTOS.length <= 12);
  for (const p of PHOTOS) assert.ok(p.by && p.source.startsWith("https://") && /^[a-z-]+$/.test(p.id));
  const unused = unusedPhotos(normaliseContent(DEFAULT_CONTENT)).map((p) => p.id);
  assert.ok(!unused.includes("sunset-shore") && unused.includes("night-sky"));
});

test("weather and next-free times are dropped once the saved feed is over 2 hours old", () => {
  const f = feed();
  assert.equal(isStale(f, now.getTime() + STALE_MS - 1), false);
  assert.equal(isStale(f, now.getTime() + STALE_MS + 1), true);
  assert.equal(feed(DEFAULT_CONTENT, { weather: null }).welcome.weather, null);
});
