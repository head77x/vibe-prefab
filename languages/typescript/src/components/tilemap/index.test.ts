// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { createTestProgram } from "../../framework/testing.js";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { NavMesh } from "../nav-mesh/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { Tilemap } from "./index.js";

class Hits extends Component {
  hits: string[] = [];
  onCollisionEnter({ other }: { other: string }): void {
    this.hits.push(other);
  }
}

const MAP = ["#######", "#.....#", "#.###.#", "#.....#", "#######"];

function setup() {
  const frames: SceneFrame[] = [];
  const hits: string[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "physics", components: [{ key: "world", type: PhysicsWorld, props: { dimensions: 2 } }] },
    { id: "map", components: [{ key: "transform", type: Transform, props: { x: 0, y: 5 } }, { key: "tiles", type: Tilemap, props: { rows: MAP, palette: { "#": { color: "#555555", solid: true, layer: "obstacle" }, ".": { color: "#aaccaa" } } } }, { key: "hits", type: Hits, props: { hits } }] },
    { id: "navmesh", components: [{ key: "transform", type: Transform, props: { x: 3.5, y: 2.5 } }, { key: "navmesh", type: NavMesh, props: { plane: "xy", size: [7, 5], cellSize: 0.5, agentRadius: 0.2 } }] },
  ]);
  const run = async (n: number) => {
    for (let i = 0; i < n; i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
  };
  return { t, frames, hits, run, M: { thing: "map", component: "tiles" } };
}

test("tilemap: draws one batch per tile kind, merges solid runs into colliders, finds cells", async () => {
  const { t, frames, run, M } = setup();
  await run(2);
  const objects = frames.at(-1)?.objects ?? [];
  assert.equal(objects.length, 2);
  assert.equal(objects.find((o) => o.color === "#555555")?.instances?.length, 7 + 2 + 5 + 2 + 7);
  // A ray down the middle column hits the top wall's top edge (row 0, y = 5).
  await t.request({ thing: "physics", component: "world" }, "raycast", { origin: [3.5, 10, 0], direction: [0, -1, 0], reply: t.replyTo("ray") });
  assert.ok(Math.abs(((t.payloads("ray")[0] as { point: number[] }).point[1] as number) - 5) < 0.01);
  await t.request(M, "cellAt", { position: [2.5, 2.5, 0], reply: t.replyTo("cell") });
  assert.deepEqual(t.payloads("cell")[0], { col: 2, row: 2, tile: "#" });
  await t.request(M, "cellCenter", { col: 1, row: 1, reply: t.replyTo("center") });
  assert.deepEqual(t.payloads("center")[0], { position: [1.5, 3.5, 0] });
  t.program.send(M, "setTile", { col: 3, row: 2, tile: "." });
  await run(1);
  await t.request(M, "getTile", { col: 3, row: 2, reply: t.replyTo("tile") });
  assert.deepEqual(t.payloads("tile")[0], { tile: ".", solid: false });
  await t.request({ thing: "physics", component: "world" }, "raycast", { origin: [3.5, 2.5, 0], direction: [0, 1, 0], maxDistance: 0.4, reply: t.replyTo("gap") });
  assert.equal((t.payloads("gap")[0] as { hit: boolean }).hit, false, "the opened cell has no collider");
});

test("tilemap: a 2D (xy) navmesh bakes from its walls and paths through the corridors", async () => {
  const { t, run } = setup();
  await run(5);
  await t.request({ thing: "navmesh", component: "navmesh" }, "findPath", { from: [1.5, 3.5, 0], to: [5.5, 1.5, 0], reply: t.replyTo("path") });
  const p = t.payloads("path")[0] as { found: boolean; partial: boolean; path: number[][] };
  assert.equal(p.found && !p.partial, true);
  assert.ok(p.path.every((q) => q[0] as number > 0.9 && (q[0] as number) < 6.1 && (q[1] as number) > 0.9 && (q[1] as number) < 4.1), "inside the walls");
  assert.ok(p.path.length >= 3, "turns a corner");
});

test("tilemap: tile colliders report collisions like a collider", async () => {
  const { t, hits, run } = setup();
  const { Collider } = await import("../collider/index.js");
  const { Rigidbody } = await import("../rigidbody/index.js");
  t.program.addThing({ id: "ball", components: [{ key: "transform", type: Transform, props: { x: 2.5, y: 3.5 } }, { key: "collider", type: Collider, props: { radius: 0.3 } }, { key: "body", type: Rigidbody }] });
  await run(60);
  assert.ok(hits.includes("ball"), `hits: ${hits}`);
});
