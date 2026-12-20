// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { Timer } from "./index.js";

test("timer: fires every interval of Program time, once per late tick, and can stop", async () => {
  const TIMER = { thing: "clock", component: "timer" };
  const t = createTestProgram([{ id: "clock", components: [{ key: "timer", type: Timer, props: { interval: 500, onTimer: PROBE } }] }]);
  for (let i = 0; i < 10; i++) t.program.tick(0.1);
  assert.deepEqual(t.payloads("onTimer"), [{ sender: "clock", count: 1 }, { sender: "clock", count: 2 }]);
  t.program.tick(3);
  assert.equal(t.payloads("onTimer").length, 3);
  await t.request(TIMER, "setEnabled", { enabled: false });
  t.program.tick(1);
  t.program.tick(1);
  assert.equal(t.payloads("onTimer").length, 3);
  await t.request(TIMER, "setEnabled", { enabled: true });
  await t.request(TIMER, "setInterval", { interval: 100 });
  t.program.tick(0.05);
  t.program.tick(0.05);
  assert.equal(t.payloads("onTimer").length, 4);
});
