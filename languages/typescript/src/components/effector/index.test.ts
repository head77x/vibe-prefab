// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Collider } from "../collider/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { Rigidbody } from "../rigidbody/index.js";
import { Transform } from "../transform/index.js";
import { Effector } from "./index.js";

const zone = (id: string, x: number, effector: Record<string, unknown>) => ({
  id,
  components: [
    { key: "transform", type: Transform, props: { x, y: 0 } },
    { key: "collider", type: Collider, props: { shape: "box", size: [4, 40, 1], isTrigger: true, isStatic: true } },
    { key: "effector", type: Effector, props: effector },
  ],
});
const ball = (id: string, x: number) => ({ id, components: [{ key: "transform", type: Transform, props: { x, y: 0 } }, { key: "collider", type: Collider, props: { radius: 0.3 } }, { key: "body", type: Rigidbody }] });

test("effector: an updraft lifts, a point effector pushes away, buoyancy floats at the surface", async () => {
  const t = createTestProgram([
    { id: "physics", components: [{ key: "world", type: PhysicsWorld }] },
    zone("updraft", 0, { kind: "area", force: [0, 20, 0] }),
    zone("blast", 10, { kind: "point", magnitude: 30 }),
    zone("pool", 20, { kind: "buoyancy", surfaceLevel: 2, density: 8, drag: 3 }),
    ball("leaf", 0),
    ball("rock", 10.5),
    ball("duck", 20),
  ]);
  for (let i = 0; i < 300; i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
  const pose = async (id: string) => {
    await t.request({ thing: id, component: "transform" }, "getPose", { reply: t.replyTo(id) });
    return t.payloads(id).at(-1) as { x: number; y: number };
  };
  assert.ok((await pose("leaf")).y > 10, "the updraft lifts the leaf");
  assert.ok((await pose("rock")).x > 11.5, "the blast pushes the rock away");
  assert.ok(Math.abs((await pose("duck")).y - 2) < 0.5, `the duck floats near the surface (${(await pose("duck")).y})`);
});
