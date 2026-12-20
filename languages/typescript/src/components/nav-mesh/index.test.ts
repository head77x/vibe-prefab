// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3 } from "../../interfaces/physics.js";
import { NavLink } from "../nav-link/index.js";
import { NavObstacle } from "../nav-obstacle/index.js";
import { Transform } from "../transform/index.js";
import { navWorld } from "./nav.testkit.js";

test("nav-mesh: bakes walkable ground from the physics world, around obstacles", async () => {
  const { run, ask } = navWorld();
  assert.match(String((await ask("findPath", { from: [0, 0, 0], to: [1, 0, 0] })).error), /not baked/);
  await run(4);
  const stats = (await ask("getStats", {})) as { baked: boolean; cells: number; walkable: number };
  assert.equal(stats.baked, true);
  assert.equal(stats.cells, 1600);
  // The wall (1 × 12) plus the agent radius around it is not walkable.
  assert.ok(stats.walkable < 1600 - 2 * 24 && stats.walkable > 1600 - 6 * 30, `walkable ${stats.walkable}`);
  const sample = (await ask("samplePosition", { position: [0, 0, -4], maxDistance: 2 })) as { hit: boolean; position: Vec3 };
  assert.ok(sample.hit && Math.abs(sample.position[0]) > 0.8, "the nearest walkable point is beside the wall");
  assert.equal((await ask("raycast", { from: [-5, 0, -4], to: [5, 0, -4] })).hit, true);
  assert.equal((await ask("raycast", { from: [-5, 0, 6], to: [5, 0, 6] })).hit, false);
});

test("nav-mesh: paths go around the wall, straightened, and stop short of unreachable targets", async () => {
  const { run, path } = navWorld();
  await run(4);
  const p = await path([-5, 0, -5], [5, 0, -5]);
  assert.equal(p.found, true);
  assert.equal(p.partial, false);
  assert.ok(p.path.some((q) => q[2] > 2), "goes round the end of the wall");
  assert.ok(p.path.length <= 5, `straightened to ${p.path.length} corners`);
  assert.ok(p.distance > 17.5 && p.distance < 22, `about 2 × √(5² + 7.5²) ≈ 18 plus clearance: ${p.distance}`);
  assert.ok(p.path.every((q) => Math.abs(q[1]) < 0.01), "on the floor");
  const blocked = await path([-5, 0, -5], [0, 0, -5]);
  assert.equal(blocked.partial, true);
  assert.ok(Math.abs((blocked.path.at(-1) as Vec3)[0]) < 1.5, "ends beside the wall");
});

test("nav-mesh: costly areas are walked around; carving obstacles close ways; links open them", async () => {
  const mud = { areas: [{ name: "mud", min: [-3, 4], max: [3, 10], cost: 10 }] };
  const { t, run, path } = navWorld(
    [
      { id: "crate", components: [{ key: "transform", type: Transform, props: { x: 0, z: 6 } }, { key: "obstacle", type: NavObstacle, props: { size: [1, 8.5] } }] },
      { id: "plank", components: [{ key: "transform", type: Transform, props: { x: 0, z: -9 } }, { key: "link", type: NavLink, props: { from: [-1.5, 0, 0], to: [1.5, 0, 0], activated: false } }] },
    ],
    mud,
  );
  await run(4);
  // The crate fills the way round: the far side cannot be reached.
  const shut = await path([-5, 0, -5], [5, 0, -5]);
  assert.equal(shut.partial, true);
  // A plank across the wall (an off-mesh link) opens a way.
  t.program.send({ thing: "plank", component: "link" }, "setProps", { activated: true });
  await run(1);
  const over = await path([-5, 0, -5], [5, 0, -5]);
  assert.equal(over.partial, false);
  assert.ok(over.path.some((q) => Math.abs(q[0] + 1.5) < 1e-6 && Math.abs(q[2] + 9) < 1e-6), "goes over the plank");
  // Move the crate away: the way round is open again, but it is muddy, so the path keeps out of the mud where it can.
  t.program.send({ thing: "plank", component: "link" }, "setProps", { activated: false });
  t.program.send({ thing: "crate", component: "transform" }, "setPosition", { x: 8, z: -8 });
  await run(2);
  const round = await path([-5, 0, 6], [5, 0, 6]);
  assert.equal(round.partial, false);
  assert.ok(round.path.some((q) => q[2] < 4 || q[2] > 10), "it bends around the mud");
});
