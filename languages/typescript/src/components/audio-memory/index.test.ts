// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { runAudioConformance } from "../../interfaces/audio.testkit.js";
import { AudioMemory } from "./index.js";

runAudioConformance("audio-memory", AudioMemory);

test("audio-memory: clips that do not loop end after their length, at their pitch, and tell their owner", async () => {
  const t = createTestProgram([{ id: "audio", components: [{ key: "audio", type: AudioMemory, props: { clipLengths: { "beep.wav": 1 } } }] }]);
  const A = { thing: "audio", component: "audio" };
  t.program.send(A, "setSource", { source: { id: "beep", clip: "beep.wav", pitch: 2 }, to: PROBE });
  t.program.send(A, "play", { id: "beep" });
  await t.program.whenIdle();
  for (let i = 0; i < 20; i++) t.program.tick(0.02);
  await t.program.whenIdle();
  assert.equal(t.payloads("onSourceEnded").length, 0);
  for (let i = 0; i < 6; i++) t.program.tick(0.02);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("onSourceEnded"), [{ id: "beep" }]);
});
