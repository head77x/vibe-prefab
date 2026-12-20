// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { alongPath, Animation, ease, mixColor } from "./index.js";

test("animation: FireMonkey interpolations, colors, and paths", () => {
  assert.equal(ease(0.5, "linear"), 0.5);
  assert.equal(ease(0.5, "quadratic", "in"), 0.25);
  assert.equal(ease(0.5, "quadratic", "out"), 0.75);
  assert.equal(ease(0.25, "quadratic", "inOut"), 0.125);
  for (const i of ["cubic", "sinusoidal", "exponential", "circular", "elastic", "back", "bounce"] as const) {
    assert.ok(Math.abs(ease(0, i)) < 1e-9 && Math.abs(ease(1, i) - 1) < 1e-9, i);
  }
  assert.ok(ease(0.2, "back") < 0, "back goes below 0 first");
  assert.equal(mixColor("#000000", "#ff8000", 0.5), "#804000");
  assert.equal(mixColor("#fff", "#000", 1), "#000000");
  assert.deepEqual(alongPath([[0, 0], [10, 0], [10, 10]], 0.75), [10, 5]);
  assert.deepEqual(alongPath([[3, 4]], 0.5), [3, 4]);
});

const run = (props: Record<string, unknown>) => createTestProgram([{ id: "spin", components: [{ key: "animation", type: Animation, props: { target: PROBE, action: "set", onFinish: PROBE, ...props } }] }]);
const values = (t: ReturnType<typeof run>, key = "rotationAngle") => t.payloads("set").map((p) => p[key]);

test("animation: runs on Program time, ends at the stop value, and reports OnFinish", async () => {
  const t = run({ from: 0, to: 100, duration: 1, enabled: true });
  for (let i = 0; i < 5; i++) t.program.tick(0.25);
  await t.program.whenIdle();
  assert.deepEqual(values(t), [0, 25, 50, 75, 100]);
  assert.equal(t.payloads("onFinish").length, 1);
});

test("animation: delay, auto-reverse, loop, inverse, pause, and stop", async () => {
  const t = run({ from: 0, to: 10, duration: 0.5, delay: 0.5, autoReverse: true, loop: true, enabled: true });
  for (let i = 0; i < 8; i++) t.program.tick(0.25);
  assert.deepEqual(values(t), [0, 5, 10, 5, 0, 5, 10]);
  await t.request({ thing: "spin", component: "animation" }, "pause");
  t.program.tick(0.25);
  assert.equal(values(t).length, 7);
  await t.request({ thing: "spin", component: "animation" }, "resume");
  await t.request({ thing: "spin", component: "animation" }, "stop");
  assert.equal(values(t).at(-1), 10);
  t.program.tick(0.25);
  assert.equal(t.payloads("onFinish").length, 0);

  const inv = run({ from: 0, to: 10, duration: 0.5, inverse: true });
  await inv.request({ thing: "spin", component: "animation" }, "play");
  inv.program.tick(0.25);
  inv.program.tick(0.25);
  assert.deepEqual(values(inv), [10, 5, 0]);
});

test("animation: color and path animations", async () => {
  const color = run({ kind: "color", property: "fill", from: "#000000", to: "#ffffff", duration: 1, enabled: true });
  color.program.tick(0.5);
  assert.deepEqual(values(color, "fill"), ["#000000", "#808080"]);
  const path = run({ kind: "path", path: [[0, 0], [100, 0]], duration: 1, interpolation: "quadratic", animationType: "out", enabled: true });
  path.program.tick(0.5);
  assert.deepEqual(path.payloads("set").at(-1), { left: 75, top: 0 });
});
