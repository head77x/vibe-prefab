// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, Probe } from "../../framework/testing.js";
import { Collider } from "../collider/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { Transform } from "../transform/index.js";
import { Rigidbody } from "./index.js";

const setup = (world: Record<string, unknown> = {}, rb: Record<string, unknown> = {}) => {
  const heard: { action: string; payload: Record<string, unknown> }[] = [];
  const t = createTestProgram([
    { id: "physics", components: [{ key: "world", type: PhysicsWorld, props: world }] },
    { id: "ground", components: [{ key: "transform", type: Transform, props: { y: -0.5 } }, { key: "collider", type: Collider, props: { shape: "box", size: [20, 1, 1], isStatic: true } }] },
    { id: "crate", components: [{ key: "transform", type: Transform, props: { y: 3, rz: 0 } }, { key: "collider", type: Collider, props: { shape: "box", size: [1, 1, 1] } }, { key: "body", type: Rigidbody, props: rb }, { key: "ear", type: Probe, props: { received: heard } }] },
  ]);
  const pose = async () => {
    await t.request({ thing: "crate", component: "transform" }, "getPose", { reply: t.replyTo("pose") });
    return t.payloads("pose").at(-1) as { x: number; y: number; rz: number };
  };
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) t.program.tick(1 / 60);
  };
  return { t, heard, pose, run, BODY: { thing: "crate", component: "body" } };
};

test("rigidbody: gravity moves the transform until the crate lands, and it hears onCollisionEnter", async () => {
  const s = setup();
  s.run(2);
  await s.t.program.whenIdle();
  assert.ok(Math.abs((await s.pose()).y - 0.5) < 0.05);
  assert.equal(s.heard.find((h) => h.action === "onCollisionEnter")?.payload.other, "ground");
});

test("rigidbody: forces, impulses, velocity, movePosition, kinematic, and constant force", async () => {
  const s = setup({ gravity: [0, 0, 0] }, { freezeRotation: true });
  s.run(0.1);
  await s.t.request(s.BODY, "addForce", { force: [6, 0, 0], mode: "impulse" });
  s.run(1);
  await s.t.program.whenIdle();
  assert.ok(Math.abs((await s.pose()).x - 6) < 0.15, `moved to ${(await s.pose()).x}`);
  await s.t.request(s.BODY, "getVelocity", { reply: s.t.replyTo("v") });
  assert.ok(Math.abs((s.t.payloads("v")[0]?.velocity as number[])[0] as number) - 6 < 1e-6);
  await s.t.request(s.BODY, "movePosition", { position: [0, 5, 0] });
  await s.t.request(s.BODY, "setVelocity", { velocity: [0, 0, 0] });
  s.run(0.1);
  await s.t.program.whenIdle();
  assert.deepEqual([(await s.pose()).x, (await s.pose()).y], [0, 5]);
  await s.t.request(s.BODY, "setProps", { constantForce: [0, 2, 0] });
  s.run(1);
  await s.t.program.whenIdle();
  assert.ok((await s.pose()).y > 5.8, `a constant force pushed it up to ${(await s.pose()).y}`);

  const k = setup({}, { bodyType: "kinematic", velocity: [1, 0, 0] });
  k.run(1);
  await k.t.program.whenIdle();
  const p = await k.pose();
  assert.ok(Math.abs(p.x - 1) < 0.05 && Math.abs(p.y - 3) < 1e-9, "a kinematic body ignores gravity and keeps its velocity");
});

test("rigidbody: torque turns a 2D body", async () => {
  const s = setup({ gravity: [0, 0, 0] });
  s.run(0.1);
  await s.t.request(s.BODY, "addTorque", { torque: 2, mode: "impulse" });
  s.run(0.5);
  await s.t.program.whenIdle();
  assert.ok((await s.pose()).rz > 1, `turned to ${(await s.pose()).rz}`);
});
