/**
 * Opening hours, the blank screen, and the made-up "next free" times, all in the practice's time zone (Dublin).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_HOURS, greeting, isBlank, isOpen, localParts, normaliseHours } from "../core/hours.ts";
import { fakeNextFree, firstOpenSlot, slotLabel } from "../core/nextfree.ts";
import { DEFAULT_CONTENT, normaliseContent, publicFeed } from "../core/content.ts";

const fri1530 = new Date("2026-12-04T15:30:00Z");
const sun = new Date("2026-12-06T12:00:00Z");

test("opening hours, in Dublin time (winter and summer)", () => {
  assert.equal(isOpen(DEFAULT_HOURS, fri1530), true);
  assert.equal(isOpen(DEFAULT_HOURS, sun), false);
  assert.equal(isOpen(DEFAULT_HOURS, new Date("2026-12-04T17:00:00Z")), false, "Fri closes at 17:00");
  assert.equal(isOpen(DEFAULT_HOURS, new Date("2026-12-03T19:30:00Z")), true, "Thursday late opening");
  // 08:15 Irish summer time is 07:15 UTC: not yet open; 08:45 IST is open.
  assert.equal(isOpen(DEFAULT_HOURS, new Date("2026-07-06T07:15:00Z")), false);
  assert.equal(isOpen(DEFAULT_HOURS, new Date("2026-07-06T07:45:00Z")), true);
  assert.equal(localParts(new Date("2026-12-04T23:30:00Z")).date, "2026-12-04");
});

test("blank outside hours: only when asked for, and only when closed", () => {
  assert.equal(isBlank(null, sun), false);
  assert.equal(isBlank(DEFAULT_HOURS, sun), true);
  assert.equal(isBlank(DEFAULT_HOURS, fri1530), false);
  const on = publicFeed({ content: normaliseContent({ ...DEFAULT_CONTENT, blankOutsideHours: true }), version: 1, now: fri1530, weather: null });
  const off = publicFeed({ content: normaliseContent(DEFAULT_CONTENT), version: 1, now: fri1530, weather: null });
  assert.ok(on.hours && isBlank(on.hours, sun));
  assert.equal(off.hours, null);
});

test("hours are normalised: bad times keep the default, null means closed", () => {
  const h = normaliseHours({ mon: { open: "25:00", close: "10:00" }, tue: { open: "10:00", close: "09:00" }, sat: null, sun: { open: "10:00", close: "12:00" } });
  assert.deepEqual(h.mon, DEFAULT_HOURS.mon);
  assert.deepEqual(h.tue, DEFAULT_HOURS.tue);
  assert.equal(h.sat, null);
  assert.deepEqual(h.sun, { open: "10:00", close: "12:00" });
});

test("greeting follows the practice's clock", () => {
  assert.equal(greeting(new Date("2026-12-04T09:00:00Z")), "morning");
  assert.equal(greeting(fri1530), "afternoon");
  assert.equal(greeting(new Date("2026-12-04T19:00:00Z")), "evening");
});

test("next free: on a quarter hour, inside opening hours, rolling to the next open day", () => {
  const slots = fakeNextFree(["Check-up", "Hygienist", "Emergency"], DEFAULT_HOURS, fri1530);
  assert.equal(slots.length, 3);
  for (const s of slots) {
    assert.equal(s.at.getTime() % (15 * 60_000), 0);
    assert.ok(s.at > fri1530);
    assert.ok(isOpen(DEFAULT_HOURS, s.at));
  }
  // Friday 16:50: too late for a 30-minute slot today, so Saturday morning.
  const late = firstOpenSlot(DEFAULT_HOURS, new Date("2026-12-04T16:50:00Z"));
  assert.equal(late?.toISOString(), "2026-12-05T09:00:00.000Z");
  // Saturday 13:00 close: Sunday closed, so Monday 08:30.
  assert.equal(firstOpenSlot(DEFAULT_HOURS, new Date("2026-12-05T12:45:00Z"))?.toISOString(), "2026-12-07T08:30:00.000Z");
  // Closed every day: nothing to show.
  const shut = normaliseHours({ mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null });
  assert.equal(fakeNextFree(["X"], shut, fri1530).length, 0);
});

test("next free times are stable between feeds (no flicker on the TV)", () => {
  const a = fakeNextFree(["A", "B"], DEFAULT_HOURS, new Date("2026-12-07T10:00:00Z"));
  const b = fakeNextFree(["A", "B"], DEFAULT_HOURS, new Date("2026-12-07T10:00:30Z"));
  assert.deepEqual(a.map((x) => x.at.toISOString()), b.map((x) => x.at.toISOString()));
});

test("slot labels: Today, Tomorrow, or the date", () => {
  assert.equal(slotLabel(new Date("2026-12-04T16:15:00Z"), fri1530), "Today · 16:15");
  assert.equal(slotLabel(new Date("2026-12-05T09:00:00Z"), fri1530), "Tomorrow · 09:00");
  assert.equal(slotLabel(new Date("2026-12-07T10:30:00Z"), fri1530), "Mon 7 Dec · 10:30");
});
