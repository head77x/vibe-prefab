// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { MotionSensor } from "./index.js";

test("motion-sensor: reports devicemotion while active, at most every interval", async () => {
  const target = new EventTarget();
  const t = createTestProgram([{ id: "m", components: [{ key: "sensor", type: MotionSensor, props: { target, interval: 1000, active: true, onDataChanged: PROBE } }] }]);
  await t.program.whenIdle();
  const shake = (x: number) => target.dispatchEvent(Object.assign(new Event("devicemotion"), { acceleration: { x, y: 0, z: 0 }, accelerationIncludingGravity: { x, y: 9.8, z: 0 }, rotationRate: { alpha: 1, beta: 2, gamma: 3 } }));
  shake(1);
  shake(2); // within the interval: dropped
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("onDataChanged"), [{ sender: "m", acceleration: { x: 1, y: 0, z: 0 }, gravity: { x: 1, y: 9.8, z: 0 }, rotation: { alpha: 1, beta: 2, gamma: 3 } }]);
  await t.request({ thing: "m", component: "sensor" }, "setActive", { active: false });
  await t.request({ thing: "m", component: "sensor" }, "requestPermission", { reply: t.replyTo("perm") });
  assert.deepEqual(t.payloads("perm"), [{ granted: true }]);
});
