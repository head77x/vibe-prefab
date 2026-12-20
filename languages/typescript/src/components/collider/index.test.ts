// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, Probe } from "../../framework/testing.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { Transform } from "../transform/index.js";
import { Collider } from "./index.js";

test("collider: overlapping triggers on paired layers broadcast onTriggerEnter and onHit to their own Thing", async () => {
  const heard: { action: string; payload: Record<string, unknown> }[] = [];
  const thing = (id: string, x: number, layer: string) => ({
    id,
    components: [
      { key: "transform", type: Transform, props: { x } },
      { key: "collider", type: Collider, props: { shape: "circle", radius: 0.5, layer, isTrigger: true } },
      { key: "ear", type: Probe, props: { received: heard } },
    ],
  });
  const t = createTestProgram([
    { id: "physics", components: [{ key: "world", type: PhysicsWorld, props: { gravity: [0, 0, 0], pairs: [["bullet", "enemy"]] } }] },
    thing("b1", 0, "bullet"),
    thing("e1", 0.8, "enemy"),
    thing("e2", 5, "enemy"),
    thing("x1", 0.1, "scenery"),
  ]);
  for (let i = 0; i < 3; i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
  const enters = heard.filter((h) => h.action === "onTriggerEnter").map((h) => h.payload.other).sort();
  assert.deepEqual(enters, ["b1", "e1"]);
  const hits = heard.filter((h) => h.action === "onHit").map((h) => `${h.payload.other}:${h.payload.otherLayer}`);
  assert.ok(hits.includes("e1:enemy") && hits.includes("b1:bullet"));
  assert.ok(!hits.some((h) => h.startsWith("x1") || h.startsWith("e2")));
});

test("collider: solid colliders report collisions; static ones send their pose once", async () => {
  const heard: { action: string; payload: Record<string, unknown> }[] = [];
  const t = createTestProgram([
    { id: "physics", components: [{ key: "world", type: PhysicsWorld, props: { gravity: [0, 0, 0] } }] },
    { id: "wall", components: [{ key: "transform", type: Transform, props: { x: 1 } }, { key: "collider", type: Collider, props: { shape: "box", size: [1, 4, 1], isStatic: true } }, { key: "ear", type: Probe, props: { received: heard } }] },
    { id: "box", components: [{ key: "transform", type: Transform, props: { x: 0.2 } }, { key: "collider", type: Collider, props: { shape: "polygon", points: [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]] } }] },
  ]);
  for (let i = 0; i < 2; i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
  assert.equal(heard.find((h) => h.action === "onCollisionEnter")?.payload.other, "box");
  await t.request({ thing: "wall", component: "transform" }, "setPosition", { x: 50 });
  for (let i = 0; i < 2; i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
  assert.ok(!heard.some((h) => h.action === "onCollisionExit"), "a static collider does not follow its transform");
});
