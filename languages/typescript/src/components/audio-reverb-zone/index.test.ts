// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { AudioListener } from "../audio-listener/index.js";
import { AudioMemory } from "../audio-memory/index.js";
import { Transform } from "../transform/index.js";
import { AudioReverbZone, REVERB_PRESETS } from "./index.js";

test("audio-reverb-zone: the listener hears the preset's echo inside, fading out toward maxDistance", async () => {
  const t = createTestProgram([
    { id: "audio", components: [{ key: "audio", type: AudioMemory }] },
    { id: "cave", components: [{ key: "transform", type: Transform, props: { x: 0 } }, { key: "zone", type: AudioReverbZone, props: { preset: "cave", minDistance: 2, maxDistance: 6 } }] },
    { id: "ears", components: [{ key: "transform", type: Transform, props: { x: 1 } }, { key: "listener", type: AudioListener }] },
  ]);
  const wet = async () => {
    t.program.tick(0.1);
    await t.program.whenIdle();
    await t.request({ thing: "audio", component: "audio" }, "getStats", { reply: t.replyTo("stats") });
    return (t.payloads("stats").at(-1) as { reverb: number }).reverb;
  };
  t.program.tick(0);
  assert.equal(await wet(), REVERB_PRESETS.cave?.wet);
  t.program.send({ thing: "ears", component: "transform" }, "setPosition", { x: 4, y: 0, z: 0 });
  assert.ok(Math.abs((await wet()) - 0.3) < 1e-9, "half way out");
  t.program.send({ thing: "cave", component: "zone" }, "setProps", { preset: "custom", wet: 1, decay: 2, maxDistance: 4.0001 });
  assert.ok((await wet()) < 0.001, "custom zone ends at its edge");
  t.program.destroyThing("cave");
  assert.equal(await wet(), 0, "a destroyed zone stops echoing");
});
