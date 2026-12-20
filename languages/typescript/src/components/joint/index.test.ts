// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, Probe, PROBE } from "../../framework/testing.js";
import { Collider } from "../collider/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { Rigidbody } from "../rigidbody/index.js";
import { Transform } from "../transform/index.js";
import { Joint } from "./index.js";

test("joint: a pendulum keeps its length; a weak fixed joint breaks and tells its Thing", async () => {
  const heard: { action: string; payload: Record<string, unknown> }[] = [];
  const t = createTestProgram([
    { id: "physics", components: [{ key: "world", type: PhysicsWorld }] },
    {
      id: "bob",
      components: [
        { key: "transform", type: Transform, props: { x: 2 } },
        { key: "collider", type: Collider, props: { radius: 0.2 } },
        { key: "body", type: Rigidbody },
        { key: "joint", type: Joint, props: { kind: "distance", connectedAnchor: [0, 0, 0] } },
      ],
    },
    {
      id: "lamp",
      components: [
        { key: "transform", type: Transform, props: { x: 10 } },
        { key: "collider", type: Collider, props: { radius: 0.2 } },
        { key: "body", type: Rigidbody, props: { mass: 5 } },
        { key: "joint", type: Joint, props: { kind: "fixed", connectedAnchor: [10, 0, 0], breakForce: 20, onJointBreak: PROBE } },
        { key: "ear", type: Probe, props: { received: heard } },
      ],
    },
  ]);
  let worst = 0;
  for (let i = 0; i < 120; i++) {
    t.program.tick(1 / 60);
    if (i < 5) continue;
    await t.request({ thing: "bob", component: "transform" }, "getPose", { reply: t.replyTo("p") });
    const p = t.payloads("p").at(-1) as { x: number; y: number };
    worst = Math.max(worst, Math.abs(Math.hypot(p.x, p.y) - 2));
  }
  assert.ok(worst < 0.06, `the rope stays 2 long (error ${worst})`);
  assert.equal(t.payloads("onJointBreak")[0]?.sender, "lamp");
  assert.ok(heard.some((h) => h.action === "onJointBreak"));
});
