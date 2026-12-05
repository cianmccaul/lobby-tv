/**
 * Lobby FM: off until switched on, reconnects when it drops, waits for one key press when the browser blocks sound.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { RETRY_MS, STATION, TRACKS, clampVolume, nextTrack, radioNext, stepVolume, type RadioStatus } from "../core/radio.ts";

const run = (events: Parameters<typeof radioNext>[1][], from: RadioStatus = "off") => events.reduce(radioNext, from);

test("off until switched on; nothing else wakes it", () => {
  for (const e of ["started", "not-allowed", "dropped", "retry", "unblock"] as const) assert.equal(radioNext("off", e), "off");
  assert.equal(radioNext("off", "switch-on"), "loading");
  assert.equal(run(["switch-on", "started"]), "playing");
});

test("the browser blocks sound until someone presses OK once", () => {
  assert.equal(run(["switch-on", "not-allowed"]), "blocked");
  assert.equal(run(["switch-on", "not-allowed", "dropped", "retry"]), "blocked", "stays blocked: retrying can't fix it");
  assert.equal(run(["switch-on", "not-allowed", "unblock", "started"]), "playing");
});

test("reconnects when the music drops, for as long as it's switched on", () => {
  assert.equal(run(["switch-on", "started", "dropped"]), "loading");
  assert.equal(run(["switch-on", "started", "dropped", "retry", "started"]), "playing");
  assert.equal(run(["switch-on", "started", "dropped", "switch-off", "retry"]), "off");
  assert.equal(RETRY_MS, 5000);
});

test("switching on while playing doesn't restart; switching off always stops", () => {
  assert.equal(radioNext("playing", "switch-on"), "playing");
  for (const s of ["loading", "playing", "blocked"] as const) assert.equal(radioNext(s, "switch-off"), "off");
});

test("volume steps of 10, never past 0 or 100", () => {
  assert.equal(stepVolume(40, 1), 50);
  assert.equal(stepVolume(43, 1), 50);
  assert.equal(stepVolume(100, 1), 100);
  assert.equal(stepVolume(5, -1), 0);
  assert.equal(clampVolume(NaN), 30);
  assert.equal(clampVolume(-3), 0);
});

test("a fictional station of 3–5 bundled royalty-free tracks, played in turn", () => {
  assert.equal(STATION, "Lobby FM (demo)");
  assert.ok(TRACKS.length >= 3 && TRACKS.length <= 5);
  for (const t of TRACKS) {
    assert.ok(existsSync(new URL(`../public${t.src}`, import.meta.url)), `${t.src} is bundled`);
    assert.ok(t.artist && t.source.startsWith("https://"));
  }
  assert.equal(nextTrack(TRACKS.length - 1, TRACKS.length), 0);
  assert.equal(nextTrack(0, 0), 0);
});
