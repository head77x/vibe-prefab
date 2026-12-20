// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { heading, OrientationSensor } from "./index.js";

test("orientation-sensor: compass heading", () => {
  assert.equal(heading({ alpha: 90, beta: 0, gamma: 0 }), 270);
  assert.equal(heading({ alpha: 10, beta: 0, gamma: 0, webkitCompassHeading: 42 }), 42);
  assert.equal(heading({ alpha: null, beta: 0, gamma: 0 }), null);
});

test("orientation-sensor: reports deviceorientation while active", async () => {
  const target = new EventTarget();
  const t = createTestProgram([{ id: "o", components: [{ key: "sensor", type: OrientationSensor, props: { target, interval: 0, onDataChanged: PROBE } }] }]);
  await t.request({ thing: "o", component: "sensor" }, "setActive", { active: true });
  target.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 30, beta: 10, gamma: -5, absolute: true }));
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("onDataChanged"), [{ sender: "o", alpha: 30, beta: 10, gamma: -5, heading: 330, absolute: true }]);
  await t.request({ thing: "o", component: "sensor" }, "setActive", { active: false });
  target.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 0, beta: 0, gamma: 0 }));
  await t.program.whenIdle();
  assert.equal(t.payloads("onDataChanged").length, 1);
});
