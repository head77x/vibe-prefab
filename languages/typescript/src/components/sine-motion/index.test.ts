// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { SineMotion } from "./index.js";

test("sets one velocity axis to amplitude * cos(age * frequency)", async () => {
  const t = createTestProgram([{ id: "w", components: [{ key: "sine", type: SineMotion, props: { amplitude: 2, frequency: Math.PI, velocity: PROBE } }] }]);
  t.program.tick(0.5);
  t.program.tick(0.5);
  await t.program.whenIdle();
  const speeds = t.payloads("set").map((p) => Math.round((p.vx as number) * 1000) / 1000);
  assert.deepEqual(speeds, [0, -2]);
});
