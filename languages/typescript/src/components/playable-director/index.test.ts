// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { PlayableDirector, type TimelineTrack } from "./index.js";

const TRACKS: TimelineTrack[] = [
  { kind: "value", target: PROBE, action: "setPosition", property: "x", keys: [[0, 0], [2, 10]] },
  { kind: "activation", target: PROBE, clips: [{ start: 0.5, end: 1 }, { start: 1.5, end: 3 }] },
  { kind: "signal", target: PROBE, markers: [{ time: 0, action: "cue", payload: { n: 0 } }, { time: 1, action: "cue", payload: { n: 1 } }, { time: 3, action: "cue", payload: { n: 3 } }] },
];
const setup = (props: Record<string, unknown>) => createTestProgram([{ id: "timeline", components: [{ key: "director", type: PlayableDirector, props: { tracks: TRACKS, onStopped: PROBE, ...props } }] }]);
const T = { thing: "timeline", component: "director" };
const run = async (t: ReturnType<typeof setup>, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
};

test("playable-director: value, activation, and signal tracks play through; hold keeps the end", async () => {
  const t = setup({ playOnAwake: true });
  await run(t, 1.25);
  const xs = t.payloads("setPosition").map((p) => p.x as number);
  assert.ok(Math.abs((xs.at(-1) as number) - 6.25) < 0.2, `x ${xs.at(-1)}`);
  assert.deepEqual(t.payloads("setVisible").map((p) => p.visible), [true, false]);
  assert.deepEqual(t.payloads("cue").map((p) => p.n), [0, 1]);
  await run(t, 2.5);
  assert.deepEqual(t.payloads("setVisible").map((p) => p.visible), [true, false, true, false]);
  assert.deepEqual(t.payloads("cue").map((p) => p.n), [0, 1, 3]);
  assert.equal(t.payloads("setPosition").at(-1)?.x, 10);
  assert.deepEqual(t.payloads("onStopped"), [{ sender: "timeline" }]);
  await t.request(T, "getState", { reply: t.replyTo("s") });
  assert.deepEqual(t.payloads("s"), [{ time: 3, duration: 3, playing: false }]);
});

test("playable-director: loop fires the markers every round; scrubbing fires none; stop switches clips off", async () => {
  const t = setup({ wrapMode: "loop" });
  await run(t, 0.5);
  assert.deepEqual(t.payloads("cue"), []);
  await t.request(T, "play");
  await run(t, 7.2);
  assert.deepEqual(t.payloads("cue").map((p) => p.n), [0, 1, 3, 0, 1, 3, 0, 1]);
  await t.request(T, "pause");
  const cues = t.payloads("cue").length;
  await t.request(T, "setTime", { time: 2 });
  assert.equal(t.payloads("cue").length, cues);
  assert.equal(t.payloads("setVisible").at(-1)?.visible, true);
  assert.equal(t.payloads("setPosition").at(-1)?.x, 10);
  await t.request(T, "stop");
  assert.equal(t.payloads("setVisible").at(-1)?.visible, false);
  await t.request(T, "getState", { reply: t.replyTo("s") });
  assert.deepEqual(t.payloads("s"), [{ time: 0, duration: 3, playing: false }]);
});

test("playable-director: wrapMode none rewinds and switches off at the end; custom enter and exit actions", async () => {
  const t = setup({ wrapMode: "none", playOnAwake: true, duration: 2, tracks: [{ kind: "activation", target: PROBE, clips: [{ start: 0, end: 5 }], enter: { action: "setActive", payload: { active: true } }, exit: { action: "setActive", payload: { active: false } } }] });
  await run(t, 3);
  assert.deepEqual(t.payloads("setActive").map((p) => p.active), [true, false]);
  assert.equal(t.payloads("onStopped").length, 1);
});
