// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, Probe } from "../../framework/testing.js";
import { Collider } from "../collider/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { Transform } from "../transform/index.js";
import { CharacterController } from "./index.js";

test("character-controller: walks with gravity, stops at walls, climbs steps, jumps", async () => {
  const heard: { action: string; payload: Record<string, unknown> }[] = [];
  const block = (id: string, x: number, y: number, w: number, h: number) => ({ id, components: [{ key: "transform", type: Transform, props: { x, y } }, { key: "collider", type: Collider, props: { shape: "box", size: [w, h, 1], isStatic: true } }] });
  const t = createTestProgram([
    { id: "physics", components: [{ key: "world", type: PhysicsWorld }] },
    block("ground", 0, -0.5, 40, 1),
    block("step", 3, 0.1, 2, 0.2),
    block("wall", 8, 2, 1, 4),
    { id: "hero", components: [{ key: "transform", type: Transform, props: { y: 2 } }, { key: "cc", type: CharacterController }, { key: "ear", type: Probe, props: { received: heard } }] },
  ]);
  const HERO = { thing: "hero", component: "cc" };
  const pose = async () => {
    await t.request({ thing: "hero", component: "transform" }, "getPose", { reply: t.replyTo("p") });
    return t.payloads("p").at(-1) as { x: number; y: number };
  };
  const run = (s: number) => {
    for (let i = 0; i < Math.round(s * 60); i++) t.program.tick(1 / 60);
  };
  await t.request(HERO, "simpleMove", { speed: [0, 0, 0] });
  run(1.5);
  await t.program.whenIdle();
  assert.ok(Math.abs((await pose()).y - 0.9) < 0.05, `fell to the floor (${(await pose()).y})`);
  await t.request(HERO, "getState", { reply: t.replyTo("s") });
  assert.equal(t.payloads("s")[0]?.grounded, true);
  await t.request(HERO, "simpleMove", { speed: [3, 0, 0] });
  run(1.5);
  await t.program.whenIdle();
  assert.ok((await pose()).x > 3.5 && (await pose()).x < 7.6, `walked over the step (x ${(await pose()).x}, y ${(await pose()).y})`);
  run(2);
  await t.program.whenIdle();
  assert.ok(Math.abs((await pose()).x - 7.1) < 0.05, `stopped at the wall (${(await pose()).x})`);
  assert.ok(heard.some((h) => h.action === "onControllerColliderHit" && h.payload.other === "wall"));
  await t.request(HERO, "jump", { speed: 5 });
  run(0.3);
  await t.program.whenIdle();
  assert.ok((await pose()).y > 1.5, "jumped");
});
