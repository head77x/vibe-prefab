// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { InputScripted } from "../input-scripted/index.js";
import { FireOnInput } from "./index.js";

test("fires in its direction on ticks where fire is held", async () => {
  const t = createTestProgram([
    { id: "input", components: [{ key: "input", type: InputScripted, props: { frames: [{ fire: true }, {}, { fire: true }] } }] },
    { id: "ship", components: [{ key: "trigger", type: FireOnInput, props: { weapon: PROBE, direction: [0, -1] } }] },
  ]);
  for (let i = 0; i < 3; i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("fire"), [{ dx: 0, dy: -1 }, { dx: 0, dy: -1 }]);
});
