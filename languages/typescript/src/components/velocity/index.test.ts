// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { Velocity } from "./index.js";

test("moves the transform by velocity times dt; set changes it", async () => {
  const t = createTestProgram([{ id: "a", components: [{ key: "transform", type: Transform }, { key: "velocity", type: Velocity, props: { vx: 2 } }] }]);
  t.program.tick(0.5);
  t.program.send({ thing: "a", component: "velocity" }, "set", { vy: -4 });
  await t.program.whenIdle();
  t.program.tick(0.25);
  t.program.tick(0);
  await t.request({ thing: "a", component: "transform" }, "getPose", { reply: t.replyTo("pose") });
  assert.deepEqual(t.payloads("pose")[0], { thing: "a", x: 1.5, y: -1, z: 0, rx: 0, ry: 0, rz: 0 });
});
