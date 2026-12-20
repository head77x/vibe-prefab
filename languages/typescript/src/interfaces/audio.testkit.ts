// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram } from "../framework/testing.js";

const A = { thing: "audio", component: "audio" };
const source = (id: string, extra: Record<string, unknown> = {}) => ({ id, clip: "data:audio/wav;base64,", volume: 1, pitch: 1, loop: true, mute: false, spatialBlend: 1, minDistance: 1, maxDistance: 20, rolloff: "linear", position: [0, 0, 0], group: "sfx", filters: [], ...extra });

/** Shared conformance tests for the audio interface (its bookkeeping and mix: sources, listener, groups, zones). */
export function runAudioConformance(name: string, type: ComponentClass, props: () => Record<string, unknown> = () => ({})): void {
  const setup = () => {
    const t = createTestProgram([{ id: "audio", components: [{ key: "audio", type, props: props() }] }]);
    const get = async (id: string) => {
      await t.request(A, "getSource", { id, reply: t.replyTo(`s-${id}`) });
      return t.payloads(`s-${id}`).at(-1) as { playing: boolean; gain: number; pan: number; time: number; error?: string };
    };
    return { t, get };
  };

  test(`${name}: 3D sources fade with distance and pan to the side they are on`, async () => {
    const { t, get } = setup();
    t.program.send(A, "setListener", { listener: { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] } });
    t.program.send(A, "setSource", { source: source("near", { position: [0.5, 0, 0] }) });
    t.program.send(A, "setSource", { source: source("mid", { position: [-10.5, 0, 0] }) });
    t.program.send(A, "setSource", { source: source("far", { position: [0, 0, -30] }) });
    t.program.send(A, "setSource", { source: source("flat", { position: [0, 0, -30], spatialBlend: 0, volume: 0.5 }) });
    await t.program.whenIdle();
    const [near, mid, far, flat] = [await get("near"), await get("mid"), await get("far"), await get("flat")];
    assert.equal(near.gain, 1);
    assert.ok(Math.abs(mid.gain - 0.5) < 1e-9, `half way: ${mid.gain}`);
    assert.equal(far.gain, 0);
    assert.equal(flat.gain, 0.5);
    assert.ok(near.pan > 0.99 && mid.pan < -0.99, "right and left");
    assert.equal(flat.pan, 0);
  });

  test(`${name}: play, pause, stop, groups, mute, one-shots, reverb zones, stats`, async () => {
    const { t, get } = setup();
    t.program.send(A, "setListener", { listener: { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] } });
    t.program.send(A, "setSource", { source: source("music", { spatialBlend: 0, group: "music" }) });
    t.program.send(A, "play", { id: "music" });
    await t.program.whenIdle();
    assert.equal((await get("music")).playing, true);
    t.program.send(A, "setGroupVolume", { group: "music", volume: 0.25 });
    await t.program.whenIdle();
    assert.equal((await get("music")).gain, 0.25);
    t.program.send(A, "setVolume", { volume: 0.5 });
    await t.program.whenIdle();
    assert.equal((await get("music")).gain, 0.125);
    t.program.send(A, "pause", { id: "music" });
    await t.program.whenIdle();
    assert.equal((await get("music")).playing, false);
    t.program.send(A, "resume", { id: "music" });
    await t.program.whenIdle();
    assert.equal((await get("music")).playing, true);
    t.program.send(A, "stop", { id: "music" });
    await t.program.whenIdle();
    assert.deepEqual([(await get("music")).playing, (await get("music")).time], [false, 0]);
    t.program.send(A, "setSource", { source: source("music", { spatialBlend: 0, group: "music", mute: true }) });
    await t.program.whenIdle();
    assert.equal((await get("music")).gain, 0);
    t.program.send(A, "playOneShot", { clip: "data:audio/wav;base64,", volume: 0.8, position: [1, 0, 0] });
    t.program.send(A, "setReverbZone", { zone: { id: "cave", position: [0, 0, 0], minDistance: 2, maxDistance: 10, decay: 2, wet: 0.8 } });
    await t.program.whenIdle();
    await t.request(A, "getStats", { reply: t.replyTo("stats") });
    const stats = t.payloads("stats")[0] as { sources: number; playing: number; oneShots: number; reverb: number };
    assert.deepEqual([stats.sources, stats.playing, stats.oneShots], [1, 0, 1]);
    assert.ok(Math.abs(stats.reverb - 0.8) < 1e-9);
    t.program.send(A, "removeSource", { id: "music" });
    await t.program.whenIdle();
    assert.equal(typeof (await get("music")).error, "string");
  });
}
