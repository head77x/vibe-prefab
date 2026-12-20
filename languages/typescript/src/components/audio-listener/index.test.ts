// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { AudioMemory } from "../audio-memory/index.js";
import { AudioSource } from "../audio-source/index.js";
import { Camera } from "../camera/index.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { AudioListener } from "./index.js";

const sound = (id: string, x: number, z = 0) => ({ id, components: [{ key: "transform", type: Transform, props: { x, z } }, { key: "sound", type: AudioSource, props: { clip: "hum.wav", loop: true, spatialBlend: 1, minDistance: 1, maxDistance: 21, rolloff: "linear" } }] });

test("audio-listener: hears from its transform, and its volume scales everything", async () => {
  const t = createTestProgram([
    { id: "audio", components: [{ key: "audio", type: AudioMemory }] },
    { id: "ears", components: [{ key: "transform", type: Transform, props: { x: 11 } }, { key: "listener", type: AudioListener, props: { volume: 0.5 } }] },
    sound("hum", 0),
  ]);
  t.program.tick(0);
  t.program.tick(0.1);
  await t.program.whenIdle();
  await t.request({ thing: "hum", component: "sound" }, "getState", { reply: t.replyTo("s") });
  const s = t.payloads("s")[0] as { gain: number; pan: number };
  assert.ok(Math.abs(s.gain - 0.25) < 1e-9, `half volume, half way: ${s.gain}`);
  assert.ok(s.pan < -0.99, "the hum is to the listener's left");
});

test("audio-listener: follows a camera and faces what it looks at", async () => {
  const t = createTestProgram([
    { id: "audio", components: [{ key: "audio", type: AudioMemory }] },
    { id: "renderer", components: [{ key: "renderer", type: RendererMemory }] },
    { id: "camera", components: [{ key: "camera", type: Camera, props: { position: [0, 0, 0], target: [10, 0, 0] } }] },
    { id: "ears", components: [{ key: "listener", type: AudioListener, props: { camera: { thing: "camera", component: "camera" } } }] },
    sound("ahead", 1),
    sound("right", 0, 1),
  ]);
  t.program.tick(0);
  t.program.tick(0.1);
  await t.program.whenIdle();
  await t.request({ thing: "ahead", component: "sound" }, "getState", { reply: t.replyTo("ahead") });
  await t.request({ thing: "right", component: "sound" }, "getState", { reply: t.replyTo("right") });
  assert.ok(Math.abs((t.payloads("ahead")[0] as { pan: number }).pan) < 1e-9, "straight ahead is centered");
  assert.ok((t.payloads("right")[0] as { pan: number }).pan > 0.99, "facing +x, +z is on the right");
});
