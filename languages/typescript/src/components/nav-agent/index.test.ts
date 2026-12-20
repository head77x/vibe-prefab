// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { PROBE } from "../../framework/testing.js";
import type { Vec3 } from "../../interfaces/physics.js";
import { navWorld } from "../nav-mesh/nav.testkit.js";
import { Transform } from "../transform/index.js";
import { NavAgent } from "./index.js";

const agent = (id: string, at: Vec3, props: Record<string, unknown> = {}) => ({ id, components: [{ key: "transform", type: Transform, props: { x: at[0], y: at[1], z: at[2] } }, { key: "agent", type: NavAgent, props: { onArrived: PROBE, ...props } }] });

test("nav-agent: walks around the wall to its destination, faces where it goes, and arrives", async () => {
  const { t, run } = navWorld([agent("walker", [-5, 0, -5], { destination: [5, 0, -5], speed: 4 })]);
  const pose = async () => {
    await t.request({ thing: "walker", component: "transform" }, "getPose", { reply: t.replyTo("pose") });
    return t.payloads("pose").at(-1) as { x: number; y: number; z: number; ry: number };
  };
  let maxZ = -Infinity;
  let faced = false;
  for (let s = 0; s < 8 && t.payloads("onArrived").length === 0; s += 0.25) {
    await run(15);
    const p = await pose();
    maxZ = Math.max(maxZ, p.z);
    if (p.z > -4 && p.z < 1 && p.x < -1 && Math.abs(p.ry) < 0.9) faced = true;
    assert.ok(!(Math.abs(p.x) < 0.5 && p.z < 1.5), `never through the wall (${p.x}, ${p.z})`);
  }
  assert.equal(t.payloads("onArrived").length, 1);
  const end = await pose();
  assert.ok(Math.hypot(end.x - 5, end.z + 5) < 0.4, `arrived at (${end.x}, ${end.z})`);
  assert.ok(maxZ > 2, "went round the end of the wall");
  assert.ok(faced, "faced +z while walking up beside the wall");
  await t.request({ thing: "walker", component: "agent" }, "getState", { reply: t.replyTo("state") });
  assert.deepEqual((t.payloads("state")[0] as { hasPath: boolean; destination: unknown }).hasPath, false);
});

test("nav-agent: two agents passing each other step aside; stop and warp", async () => {
  const { t, run } = navWorld([agent("a", [-8, 0, 6], { destination: [8, 0, 6] }), agent("b", [8, 0, 6.1], { destination: [-8, 0, 6.1] })]);
  let closest = Infinity;
  for (let i = 0; i < 40; i++) {
    await run(6);
    await t.request({ thing: "a", component: "transform" }, "getPose", { reply: t.replyTo("a") });
    await t.request({ thing: "b", component: "transform" }, "getPose", { reply: t.replyTo("b") });
    const [pa, pb] = [t.payloads("a").at(-1), t.payloads("b").at(-1)] as { x: number; z: number }[];
    closest = Math.min(closest, Math.hypot((pa?.x as number) - (pb?.x as number), (pa?.z as number) - (pb?.z as number)));
  }
  assert.ok(closest > 0.5, `kept apart (closest ${closest})`);
  t.program.send({ thing: "a", component: "agent" }, "warp", { position: [-3, 0, 8] });
  t.program.send({ thing: "a", component: "agent" }, "setDestination", { position: [3, 0, 8] });
  t.program.send({ thing: "a", component: "agent" }, "stop");
  await run(30);
  await t.request({ thing: "a", component: "transform" }, "getPose", { reply: t.replyTo("a2") });
  assert.equal((t.payloads("a2")[0] as { x: number }).x, -3, "stopped agents stay put");
  t.program.send({ thing: "a", component: "agent" }, "resume");
  await run(60);
  await t.request({ thing: "a", component: "transform" }, "getPose", { reply: t.replyTo("a3") });
  assert.ok((t.payloads("a3")[0] as { x: number }).x > -2, "and walk on after resume");
});
