// SPDX-License-Identifier: Apache-2.0
import { createTestProgram } from "../../framework/testing.js";
import type { ThingSpec } from "../../framework/program.js";
import type { Vec3 } from "../../interfaces/physics.js";
import { Collider } from "../collider/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { Transform } from "../transform/index.js";
import { NavMesh } from "./index.js";

const box = (id: string, position: Vec3, size: Vec3, layer: string): ThingSpec => ({ id, components: [{ key: "transform", type: Transform, props: { x: position[0], y: position[1], z: position[2] } }, { key: "collider", type: Collider, props: { shape: "box", size, layer, isStatic: true } }] });

/** A 20 × 20 floor with a wall along x = 0 from z = −10 to z = 2 (the way around is at z > 2). */
export function navWorld(extra: ThingSpec[] = [], navProps: Record<string, unknown> = {}) {
  const t = createTestProgram([
    { id: "physics", components: [{ key: "world", type: PhysicsWorld, props: { dimensions: 3 } }] },
    box("floor", [0, -0.5, 0], [20, 1, 20], "ground"),
    box("wall", [0, 1, -4], [1, 2, 12], "obstacle"),
    { id: "navmesh", components: [{ key: "transform", type: Transform }, { key: "navmesh", type: NavMesh, props: { size: [20, 20], cellSize: 0.5, groundLayers: ["ground"], ...navProps } }] },
    ...extra,
  ]);
  const N = { thing: "navmesh", component: "navmesh" };
  const run = async (n: number) => {
    for (let i = 0; i < n; i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
  };
  let k = 0;
  const ask = async (action: string, payload: Record<string, unknown>) => {
    const name = `q${k++}`;
    await t.request(N, action, { ...payload, reply: t.replyTo(name) });
    return t.payloads(name)[0] as Record<string, unknown>;
  };
  const path = async (from: Vec3, to: Vec3) => (await ask("findPath", { from, to })) as { found: boolean; partial: boolean; path: Vec3[]; distance: number };
  return { t, N, run, ask, path };
}

