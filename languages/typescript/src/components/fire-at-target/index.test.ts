// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { FireAtTarget } from "./index.js";

test("aims at the target every interval, and holds fire while the target is missing", async () => {
  const t = createTestProgram([
    { id: "player", components: [{ key: "transform", type: Transform, props: { x: 3, y: -4 } }] },
    { id: "gunner", components: [{ key: "transform", type: Transform }, { key: "aim", type: FireAtTarget, props: { interval: 1, firstDelay: 0.5, weapon: PROBE } }] },
    { id: "blind", components: [{ key: "transform", type: Transform }, { key: "aim", type: FireAtTarget, props: { target: "nobody", firstDelay: 0, weapon: PROBE } }] },
  ]);
  for (let i = 0; i < 4; i++) t.program.tick(0.5);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("fire"), [{ dx: 3, dy: -4 }, { dx: 3, dy: -4 }]);
});
