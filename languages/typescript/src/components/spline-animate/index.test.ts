// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { Spline } from "../spline/index.js";
import { Transform } from "../transform/index.js";
import { SplineAnimate } from "./index.js";

const setup = (props: Record<string, unknown>) =>
  createTestProgram([
    { id: "path", components: [{ key: "spline", type: Spline, props: { kind: "linear", knots: [[0, 0, 0], [10, 0, 0], [10, 5, 10]] } }] },
    { id: "cart", components: [{ key: "transform", type: Transform }, { key: "move", type: SplineAnimate, props }] },
  ]);
const run = async (t: ReturnType<typeof setup>, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
};
const pose = async (t: ReturnType<typeof setup>, name: string) => {
  await t.request({ thing: "cart", component: "transform" }, "getPose", { reply: t.replyTo(name) });
  return t.payloads(name)[0] as { x: number; y: number; z: number; rx: number; ry: number };
};

test("spline-animate: moves along by duration, faces along the curve, and completes once", async () => {
  const t = setup({ duration: 2, loop: "once", onCompleted: PROBE });
  await run(t, 0.5);
  const quarter = await pose(t, "q");
  const length = 10 + Math.hypot(5, 10);
  assert.ok(Math.abs(quarter.x - (length / 4)) < 0.4, `x ${quarter.x}`);
  assert.ok(Math.abs(quarter.ry - Math.PI / 2) < 1e-3, `faces +x (ry ${quarter.ry})`);
  await run(t, 2);
  const end = await pose(t, "end");
  assert.ok(Math.abs(end.x - 10) < 1e-3 && Math.abs(end.y - 5) < 1e-3 && Math.abs(end.z - 10) < 1e-3);
  assert.ok(end.rx < -0.3, "pitched up the slope");
  assert.deepEqual(t.payloads("onCompleted"), [{ sender: "cart" }]);
});

test("spline-animate: speed sets the pace; ping-pong comes back; pause, setNormalizedTime, and state", async () => {
  const t = setup({ speed: 5, loop: "pingPong", alignment: "none" });
  await run(t, 1);
  const p = await pose(t, "p");
  assert.ok(Math.abs(p.x - 5) < 0.3, `5 units in a second (${p.x})`);
  assert.equal(p.ry, 0);
  const length = 10 + Math.hypot(5, 10);
  await run(t, length / 5 + 1);
  await t.request({ thing: "cart", component: "move" }, "getState", { reply: t.replyTo("s1") });
  const s1 = t.payloads("s1")[0] as { t: number; playing: boolean };
  // 1 + length / 5 + 1 seconds at 5 units a second: past the end and on the way back, about half way.
  assert.ok(s1.t > 0.45 && s1.t < 0.62 && s1.playing, JSON.stringify(s1));
  await t.request({ thing: "cart", component: "move" }, "pause");
  await t.request({ thing: "cart", component: "move" }, "setNormalizedTime", { t: 0.5 });
  await run(t, 0.5);
  await t.request({ thing: "cart", component: "move" }, "getState", { reply: t.replyTo("s2") });
  assert.deepEqual([(t.payloads("s2")[0] as { t: number }).t, (t.payloads("s2")[0] as { playing: boolean }).playing], [0.5, false]);
  assert.deepEqual(t.errors, []);
});
