// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { AudioMemory } from "../audio-memory/index.js";
import { Transform } from "../transform/index.js";
import { AudioSource } from "./index.js";
import { AssetLibrary } from "../asset-library/index.js";

function setup(props: Record<string, unknown>) {
  const t = createTestProgram([
    { id: "audio", components: [{ key: "audio", type: AudioMemory }] },
    { id: "bell", components: [{ key: "transform", type: Transform, props: { x: 3 } }, { key: "sound", type: AudioSource, props: { clip: "bell.wav", ...props } }] },
  ]);
  const S = { thing: "bell", component: "sound" };
  const state = async () => {
    await t.request(S, "getState", { reply: t.replyTo("state") });
    return t.payloads("state").at(-1) as { playing: boolean; gain: number; pan: number; time: number };
  };
  return { t, S, state };
}

test("audio-source: plays on awake from the Thing's position, follows it, and ends with onEnded", async () => {
  const { t, S, state } = setup({ spatialBlend: 1, minDistance: 1, maxDistance: 11, rolloff: "linear", clipLength: 0.5, onEnded: PROBE });
  t.program.tick(0);
  await t.program.whenIdle();
  let s = await state();
  assert.equal(s.playing, true);
  assert.ok(Math.abs(s.gain - 0.8) < 1e-9, `3 m away: ${s.gain}`);
  t.program.send({ thing: "bell", component: "transform" }, "setPosition", { x: -6, y: 0, z: 0 });
  t.program.tick(0.1);
  await t.program.whenIdle();
  s = await state();
  assert.ok(Math.abs(s.gain - 0.5) < 1e-9 && s.pan < -0.99, "moved to the left, farther");
  for (let i = 0; i < 5; i++) t.program.tick(0.1);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("onEnded"), [{ sender: "bell" }]);
  assert.equal((await state()).playing, false);
});

test("audio-source: play, pause, unpause, stop, setProps, and one-shots", async () => {
  const { t, S, state } = setup({ playOnAwake: false, loop: true, volume: 0.5 });
  t.program.tick(0);
  await t.program.whenIdle();
  assert.equal((await state()).playing, false);
  t.program.send(S, "play");
  await t.program.whenIdle();
  t.program.tick(0.25);
  await t.program.whenIdle();
  t.program.send(S, "pause");
  await t.program.whenIdle();
  t.program.tick(0.25);
  t.program.send(S, "unpause");
  await t.program.whenIdle();
  let s = await state();
  assert.equal(s.playing, true);
  assert.ok(Math.abs(s.time - 0.25) < 1e-9, `kept its place: ${s.time}`);
  t.program.send(S, "setProps", { volume: 0.2, mute: false });
  await t.program.whenIdle();
  assert.ok(Math.abs((await state()).gain - 0.2) < 1e-9);
  t.program.send(S, "stop");
  t.program.send(S, "playOneShot", { clip: "ding.wav", volume: 0.5 });
  await t.program.whenIdle();
  s = await state();
  assert.deepEqual([s.playing, s.time], [false, 0]);
  await t.request({ thing: "audio", component: "audio" }, "getStats", { reply: t.replyTo("stats") });
  assert.equal((t.payloads("stats")[0] as { oneShots: number }).oneShots, 1);
});

test("audio-source: an asset:<id> clip waits for its URL, then plays; one-shots too", async () => {
  const played: { clip: string }[] = [];
  const t = createTestProgram([
    { id: "assets", components: [{ key: "assets", type: AssetLibrary, props: { manifest: { version: "1", baseURL: "https://cdn.example.test/game/", assets: [{ id: "bell", url: "sfx/bell.ogg" }, { id: "ding", url: "sfx/ding.ogg" }] } } }] },
    { id: "audio", components: [{ key: "audio", type: AudioMemory, props: { played } }] },
    { id: "bell", components: [{ key: "transform", type: Transform }, { key: "sound", type: AudioSource, props: { clip: "asset:bell", loop: true } }] },
    { id: "gone", components: [{ key: "transform", type: Transform }, { key: "sound", type: AudioSource, props: { clip: "asset:missing" } }] },
  ]);
  t.program.tick(0);
  await t.program.whenIdle();
  await t.request({ thing: "bell", component: "sound" }, "getState", { reply: t.replyTo("bell") });
  assert.equal(t.payloads("bell")[0]?.playing, true);
  await t.request({ thing: "gone", component: "sound" }, "getState", { reply: t.replyTo("gone") });
  assert.match(String(t.payloads("gone")[0]?.error), /no audio source/, "an unknown asset is never registered");
  await t.request({ thing: "bell", component: "sound" }, "playOneShot", { clip: "asset:ding" });
  await t.request({ thing: "bell", component: "sound" }, "playOneShot", { clip: "plain.wav" });
  assert.deepEqual(played.map((p) => p.clip), ["https://cdn.example.test/game/sfx/ding.ogg", "plain.wav"]);
});
