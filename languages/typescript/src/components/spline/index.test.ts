// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { LineRenderer } from "../line-renderer/index.js";
import { Spline } from "./index.js";

const S = { thing: "path", component: "spline" };
const setup = (props: Record<string, unknown>) => createTestProgram([{ id: "path", components: [{ key: "spline", type: Spline, props }, { key: "line", type: LineRenderer }] }]);
const near = (a: number[], b: number[], e = 1e-3) => a.every((v, i) => Math.abs(v - (b[i] as number)) < e);

test("spline: straight segments are evaluated by distance, with tangents and the length", async () => {
  const t = setup({ kind: "linear", knots: [[0, 0, 0], [10, 0, 0], [10, 0, 30]] });
  for (const [i, k] of [0, 0.25, 0.5, 1, 1.5].entries()) t.program.send(S, "evaluate", { t: k, reply: t.replyTo(`e${i}`) });
  await t.program.whenIdle();
  const e = (i: number) => t.payloads(`e${i}`)[0] as { position: number[]; tangent: number[]; length: number; t: number };
  assert.ok(Math.abs(e(0).length - 40) < 1e-6);
  assert.ok(near(e(0).position, [0, 0, 0]) && near(e(0).tangent, [1, 0, 0]));
  assert.ok(near(e(1).position, [10, 0, 0], 0.05), `${e(1).position}`);
  assert.ok(near(e(2).position, [10, 0, 10], 0.05) && near(e(2).tangent, [0, 0, 1]));
  assert.ok(near(e(3).position, [10, 0, 30]) && near(e(4).position, [10, 0, 30]));
  assert.equal(e(4).t, 1);
});

test("spline: a closed Catmull-Rom curve passes through its knots, wraps, draws, and finds the nearest point", async () => {
  const t = setup({ closed: true, knots: [[5, 0, 0], [0, 0, 5], [-5, 0, 0], [0, 0, -5]], line: { component: "line" } });
  t.program.send(S, "evaluate", { t: 1.25, reply: t.replyTo("wrapped") });
  t.program.send(S, "evaluate", { t: 0, reply: t.replyTo("first") });
  t.program.send(S, "getNearest", { position: [-9, 0, 0.2], reply: t.replyTo("nearest") });
  await t.program.whenIdle();
  const wrapped = t.payloads("wrapped")[0] as { position: number[]; t: number; length: number };
  assert.ok(Math.abs(wrapped.t - 0.25) < 1e-9);
  assert.ok(near(wrapped.position, [0, 0, 5], 0.05), `${wrapped.position}`);
  assert.ok(wrapped.length > 4 * Math.SQRT2 * 5 && wrapped.length < 2 * Math.PI * 5 + 1, `${wrapped.length}`);
  assert.ok(near((t.payloads("first")[0] as { tangent: number[] }).tangent, [0, 0, 1], 0.05));
  const nearest = t.payloads("nearest")[0] as { t: number; position: number[]; distance: number };
  assert.ok(Math.abs(nearest.t - 0.5) < 0.03 && Math.abs(nearest.distance - 4) < 0.1, JSON.stringify(nearest));
  t.program.tick(1 / 60);
  await t.program.whenIdle();
  t.program.send(S, "setKnot", { index: 0, position: [8, 0, 0] });
  t.program.send(S, "evaluate", { t: 0, reply: t.replyTo("moved") });
  await t.program.whenIdle();
  assert.ok(near((t.payloads("moved")[0] as { position: number[] }).position, [8, 0, 0]));
  assert.deepEqual(t.errors, []);
});
