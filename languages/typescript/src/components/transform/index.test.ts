// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { composePose, eulerMatrix, relativePose, Transform } from "./index.js";

test("moves, places, rotates, and answers with its pose", async () => {
  const t = createTestProgram([{ id: "a", components: [{ key: "transform", type: Transform, props: { x: 1 } }] }]);
  const T = { thing: "a", component: "transform" };
  t.program.send(T, "moveBy", { dx: 2, dy: 3 });
  t.program.send(T, "setPosition", { z: 5 });
  t.program.send(T, "rotateBy", { rz: 0.5 });
  await t.request(T, "getPose", { reply: t.replyTo("pose") });
  assert.deepEqual(t.payloads("pose"), [{ thing: "a", x: 3, y: 3, z: 5, rx: 0, ry: 0, rz: 0.5 }]);
});

test("with a parent its values are local: getPose answers the world pose through the chain of parents", async () => {
  const t = createTestProgram([
    { id: "car", components: [{ key: "transform", type: Transform, props: { x: 10, ry: Math.PI / 2 } }] },
    { id: "seat", components: [{ key: "transform", type: Transform, props: { parent: "car", x: 1 } }] },
    { id: "hat", components: [{ key: "transform", type: Transform, props: { parent: "seat", y: 2, rz: 0.3 } }] },
  ]);
  await t.request({ thing: "hat", component: "transform" }, "getPose", { reply: t.replyTo("hat") });
  const hat = t.payloads("hat")[0] as Record<string, number>;
  // The car turns 90° around y: its +x points to -z.
  for (const [k, v] of Object.entries({ x: 10, y: 2, z: -1 })) assert.ok(Math.abs((hat[k] ?? NaN) - v) < 1e-9, `${k} ${hat[k]}`);
  assert.equal(hat.thing, "hat");
  // Its world rotation is the car's turn and then its own (angles may come back in another equal form).
  const world = eulerMatrix(hat.rx ?? 0, hat.ry ?? 0, hat.rz ?? 0);
  const car = eulerMatrix(0, Math.PI / 2, 0);
  const own = eulerMatrix(0, 0, 0.3);
  const want = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => [0, 1, 2].reduce((sum, k) => sum + (car[r * 3 + k] as number) * (own[k * 3 + c] as number), 0)));
  want.forEach((v, i) => assert.ok(Math.abs(v - (world[i] as number)) < 1e-9, `rotation ${i}`));
  await t.request({ thing: "hat", component: "transform" }, "getLocalPose", { reply: t.replyTo("local") });
  assert.deepEqual(t.payloads("local")[0], { thing: "hat", x: 0, y: 2, z: 0, rx: 0, ry: 0, rz: 0.3, parent: "seat" });
});

test("setWorldPosition places it at a world point through its parent; setParent changes the parent", async () => {
  const t = createTestProgram([
    { id: "car", components: [{ key: "transform", type: Transform, props: { x: 10, ry: Math.PI / 2 } }] },
    { id: "box", components: [{ key: "transform", type: Transform, props: { parent: "car" } }] },
  ]);
  const B = { thing: "box", component: "transform" };
  await t.request(B, "setWorldPosition", { x: 10, y: 1, z: -3 });
  await t.request(B, "getLocalPose", { reply: t.replyTo("a") });
  const a = t.payloads("a")[0] as Record<string, number>;
  for (const [k, v] of Object.entries({ x: 3, y: 1, z: 0 })) assert.ok(Math.abs((a[k] ?? NaN) - v) < 1e-9, `${k} ${a[k]}`);
  await t.request(B, "setParent", { parent: "" });
  await t.request(B, "getPose", { reply: t.replyTo("b") });
  assert.ok(Math.abs((t.payloads("b")[0]?.x as number) - 3) < 1e-9);
});

test("relativePose undoes composePose", () => {
  const parent = { x: 3, y: -1, z: 2, rx: 0.3, ry: -0.7, rz: 0.2 };
  const local = { x: 1, y: 2, z: -0.5, rx: -0.4, ry: 0.25, rz: 1.1 };
  const back = relativePose(parent, composePose(parent, local));
  for (const k of Object.keys(local) as (keyof typeof local)[]) assert.ok(Math.abs(back[k] - local[k]) < 1e-9, `${k}: ${back[k]} vs ${local[k]}`);
});
