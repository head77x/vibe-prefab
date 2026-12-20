// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { Velocity } from "../velocity/index.js";
import { Weapon } from "./index.js";

test("fire spawns one projectile per muzzle with position and velocity, limited by the cooldown", async () => {
  const t = createTestProgram([
    {
      id: "ship",
      components: [
        { key: "transform", type: Transform, props: { x: 1, y: 2 } },
        { key: "weapon", type: Weapon, props: { prefab: "shot", speed: 10, cooldown: 0.5, muzzles: [[-0.5, 1], [0.5, 1]] } },
      ],
    },
  ]);
  t.program.registerPrefab("shot", { tags: ["shot"], components: [{ key: "transform", type: Transform }, { key: "velocity", type: Velocity }] });
  const W = { thing: "ship", component: "weapon" };
  await t.request(W, "fire", { dx: 0, dy: 2 });
  await t.request(W, "fire", { dx: 0, dy: 1 });
  const shots = t.program.thingIds().filter((id) => id.startsWith("shot"));
  assert.equal(shots.length, 2, "the cooldown blocked the second shot");
  await t.request({ thing: shots[1] as string, component: "transform" }, "getPose", { reply: t.replyTo("pose") });
  assert.deepEqual([t.payloads("pose")[0]?.x, t.payloads("pose")[0]?.y], [1.5, 3]);
  t.program.tick(0.1);
  await t.request({ thing: shots[1] as string, component: "transform" }, "getPose", { reply: t.replyTo("moved") });
  assert.equal(t.payloads("moved")[0]?.y, 4, "the projectile flies at speed 10 along the normalized direction");
  t.program.tick(0.5);
  await t.request(W, "fire", { dx: 1, dy: 0 });
  assert.equal(t.program.thingIds().filter((id) => id.startsWith("shot")).length, 4);
});
