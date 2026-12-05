/**
 * The phone remote: commands are checked, kept in order, run once each, and move the slideshow as expected.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTO_RESUME_MS, FAST_MS, IDLE_MS, WARM_MS, WARM_FOR_MS, appendCommand, applyCommand, commandsAfter, parseCommand, parseTvState, predict, tvOnline, tvPollDelay, type Command, type Player, type TvState } from "../core/remote.ts";

const ids = ["welcome", "sunset-shore", "next", "review"];
const p0: Player = { index: 0, paused: false, radioOn: false, volume: 40 };

test("commands from outside are checked", () => {
  assert.deepEqual(parseCommand({ action: "next" }), { action: "next" });
  assert.deepEqual(parseCommand({ action: "show", slideId: "review" }), { action: "show", slideId: "review" });
  assert.equal(parseCommand({ action: "show", slideId: "../../x" }), null);
  assert.equal(parseCommand({ action: "show" }), null);
  assert.deepEqual(parseCommand({ action: "volume", value: 250 }), { action: "volume", value: 100 });
  assert.equal(parseCommand({ action: "volume", value: "loud" }), null);
  assert.equal(parseCommand({ action: "reboot" }), null);
  assert.equal(parseCommand(null), null);
  assert.deepEqual(parseCommand({ action: "next", extra: "x" }), { action: "next" }, "extra fields are dropped");
});

test("commands get rising sequence numbers, even within the same millisecond, and only the last few are kept", () => {
  let list: Command[] = [];
  const seqs: number[] = [];
  for (let i = 0; i < 14; i++) {
    const r = appendCommand(list, { action: "next" }, 1_000_000);
    list = r.list;
    seqs.push(r.cmd.seq);
  }
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
  assert.equal(new Set(seqs).size, 14);
  assert.equal(list.length, 10);
  // Old commands fall away after two minutes.
  const later = appendCommand(list, { action: "pause" }, 1_000_000 + 3 * 60_000).list;
  assert.deepEqual(later.map((c) => c.action), ["pause"]);
});

test("the TV runs each command once, in order, and ignores what was waiting before it opened", () => {
  const list: Command[] = [{ seq: 5, action: "next" }, { seq: 3, action: "prev" }];
  const first = commandsAfter(list, null);
  assert.deepEqual(first.run, []);
  assert.equal(first.lastSeq, 5);
  const more = [...list, { seq: 7, action: "pause" as const }, { seq: 6, action: "next" as const }];
  const second = commandsAfter(more, first.lastSeq);
  assert.deepEqual(second.run.map((c) => c.seq), [6, 7]);
  assert.deepEqual(commandsAfter(more, second.lastSeq).run, []);
});

test("Back / Next wrap round, Show jumps and holds, Pause / Play", () => {
  assert.equal(applyCommand(p0, { action: "next" }, ids).index, 1);
  assert.equal(applyCommand(p0, { action: "prev" }, ids).index, 3);
  assert.equal(applyCommand({ ...p0, index: 3 }, { action: "next" }, ids).index, 0);
  const shown = applyCommand(p0, { action: "show", slideId: "next" }, ids);
  assert.deepEqual([shown.index, shown.paused], [2, true]);
  assert.deepEqual(applyCommand(p0, { action: "show", slideId: "gone" }, ids), p0, "a slide that's gone does nothing");
  assert.equal(applyCommand(p0, { action: "pause" }, ids).paused, true);
  assert.equal(applyCommand({ ...p0, paused: true }, { action: "play" }, ids).paused, false);
  assert.deepEqual(applyCommand(p0, { action: "next" }, []), p0, "no slides: nothing moves");
  assert.equal(AUTO_RESUME_MS, 15 * 60_000);
});

test("radio on / off and volume from the remote", () => {
  assert.equal(applyCommand(p0, { action: "radio-on" }, ids).radioOn, true);
  assert.equal(applyCommand({ ...p0, radioOn: true }, { action: "radio-off" }, ids).radioOn, false);
  assert.equal(applyCommand(p0, { action: "vol-up" }, ids).volume, 50);
  assert.equal(applyCommand({ ...p0, volume: 95 }, { action: "vol-up" }, ids).volume, 100);
  assert.equal(applyCommand({ ...p0, volume: 3 }, { action: "vol-down" }, ids).volume, 0);
  assert.equal(applyCommand(p0, { action: "volume", value: 72 }, ids).volume, 72);
});

test("the TV's report is checked", () => {
  const s = parseTvState(new URLSearchParams("at=review&paused=1&radio=blocked&vol=300&track=Relaxation"), 99);
  assert.deepEqual(s, { slideId: "review", paused: true, blank: false, radio: "blocked", volume: 100, track: "Relaxation", at: 99 });
  const odd = parseTvState(new URLSearchParams("at=<script>&radio=loud"), 1);
  assert.equal(odd.slideId, null);
  assert.equal(odd.radio, "off");
});

test("near-instant while the remote is open, slow when nobody's using it", () => {
  assert.equal(tvPollDelay({ awake: true, sinceActiveMs: 99 * 60_000 }), FAST_MS);
  assert.ok(FAST_MS <= 600, "the TV follows within a second");
  assert.equal(tvPollDelay({ awake: false, sinceActiveMs: 0 }), WARM_MS);
  assert.equal(tvPollDelay({ awake: false, sinceActiveMs: WARM_FOR_MS + 1 }), IDLE_MS);
  const st: TvState = { slideId: "x", paused: false, blank: false, radio: "off", volume: 40, track: null, at: 1000 };
  assert.equal(tvOnline(st, 3000), true);
  assert.equal(tvOnline(st, 60_000), false);
  assert.equal(tvOnline(null, 0), false);
});

test("the remote shows a press straight away, then whatever the TV confirms", () => {
  const st: TvState = { slideId: "welcome", paused: false, blank: false, radio: "off", volume: 40, track: null, at: 1000 };
  assert.equal(predict(st, { cmd: { action: "next" }, at: 2000 }, ids).slideId, "sunset-shore");
  assert.deepEqual(predict(st, { cmd: { action: "show", slideId: "review" }, at: 2000 }, ids), { slideId: "review", paused: true, volume: 40, radioOn: false });
  assert.equal(predict(st, { cmd: { action: "radio-on" }, at: 2000 }, ids).radioOn, true);
  assert.equal(predict(st, { cmd: { action: "vol-up" }, at: 2000 }, ids).volume, 50);
  // The TV reported after the press: its word wins.
  assert.equal(predict({ ...st, at: 2500 }, { cmd: { action: "next" }, at: 2000 }, ids).slideId, "welcome");
});
