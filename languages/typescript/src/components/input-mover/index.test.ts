// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { InputScripted } from "../input-scripted/index.js";
import { InputMover } from "./index.js";

test("sets velocity from the move control times speed", async () => {
  const t = createTestProgram([
    { id: "input", components: [{ key: "input", type: InputScripted, props: { frames: [{ move: { x: 1 } }, { move: { x: -0.5, y: 0.5 } }] } }] },
    { id: "ship", components: [{ key: "mover", type: InputMover, props: { speed: 10, velocity: PROBE } }] },
  ]);
  t.program.tick(1 / 60);
  t.program.tick(1 / 60);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("set"), [{ vx: 10, vy: 0 }, { vx: -5, vy: 5 }]);
});
