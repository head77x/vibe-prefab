// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { Collider } from "../collider/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { WindZone } from "../wind-zone/index.js";
import { generateHeights, Terrain, valueNoise } from "./index.js";

test("terrain: noise heightmaps are repeatable, between 0 and 1, and fade to 0 at the border", () => {
  const a = generateHeights(17, { seed: 3, edgeFalloff: 0.2 });
  assert.deepEqual(a, generateHeights(17, { seed: 3, edgeFalloff: 0.2 }));
  assert.notDeepEqual(a, generateHeights(17, { seed: 4, edgeFalloff: 0.2 }));
  assert.ok(a.flat().every((h) => h >= 0 && h <= 1));
  assert.ok([...(a[0] as number[]), ...a.map((r) => r[0] as number)].every((h) => h === 0));
  assert.ok(Math.max(...a.flat()) > 0.2);
  assert.ok(valueNoise(1.5, 2.5, 1) >= 0 && valueNoise(1.5, 2.5, 1) <= 1);
});

function setup(props: Record<string, unknown> = {}) {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "physics", components: [{ key: "world", type: PhysicsWorld, props: { dimensions: 3 } }] },
    { id: "wind", components: [{ key: "transform", type: Transform }, { key: "wind", type: WindZone, props: { main: 3, turbulence: 0, pulseMagnitude: 0 } }] },
    {
      id: "land",
      components: [
        { key: "transform", type: Transform, props: { x: 10 } },
        { key: "collider", type: Collider, props: { isStatic: true, layer: "ground" } },
        { key: "terrain", type: Terrain, props: { size: [20, 4, 20], heights: [[0, 0, 0], [0, 1, 0], [0, 0, 0]], trees: { count: 5, minHeight: 0, maxHeight: 1, seed: 2, color: "#2e7d32", size: 1 }, grass: { count: 20, minHeight: 0, maxHeight: 1, seed: 3, color: "#7dcea0" }, windZones: [{ thing: "wind", component: "wind" }], ...props } },
      ],
    },
  ]);
  const L = { thing: "land", component: "terrain" };
  const height = async (x: number, z: number) => {
    await t.request(L, "getHeight", { x, z, reply: t.replyTo("h") });
    return t.payloads("h").at(-1) as { y: number; normal: number[]; inside: boolean };
  };
  const run = async (n: number) => {
    for (let i = 0; i < n; i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
  };
  return { t, frames, L, height, run };
}

test("terrain: draws a colored mesh with trees and grass, samples heights, and gives its collider the heightfield", async () => {
  const { t, frames, height, run } = setup();
  await run(3);
  const objects = frames.at(-1)?.objects ?? [];
  const mesh = objects.find((o) => o.id === "land/terrain");
  assert.equal(mesh?.shape, "mesh");
  assert.equal(mesh?.mesh?.positions.length, 27);
  assert.equal(mesh?.mesh?.indices.length, 24);
  assert.equal(mesh?.mesh?.colors?.length, 27);
  assert.deepEqual(mesh?.position, [10, 0, 0]);
  assert.equal(objects.find((o) => o.id === "land/terrain/trees")?.instances?.length, 5);
  assert.equal(objects.find((o) => o.id === "land/terrain/grass")?.instances?.length, 20);
  assert.equal((await height(10, 0)).y, 4, "the peak in the middle");
  assert.equal((await height(5, 0)).y, 2, "half way down");
  assert.ok((await height(5, 0)).normal[0] as number < 0, "the slope faces away from the peak");
  assert.equal((await height(50, 0)).inside, false);
  // The collider got the heightfield: a ray down hits the land at the peak.
  await t.request({ thing: "physics", component: "world" }, "raycast", { origin: [10, 10, 0], direction: [0, -1, 0], reply: t.replyTo("ray") });
  const ray = t.payloads("ray")[0] as { hit: boolean; thing: string; point: number[] };
  assert.equal(ray.thing, "land");
  assert.ok(Math.abs((ray.point[1] as number) - 4) < 0.01);
});

test("terrain: raise reshapes the land, the mesh, and the collider; grass leans with the wind", async () => {
  const { t, frames, L, height, run } = setup();
  await run(3);
  const before = frames.at(-1)?.objects.find((o) => o.id === "land/terrain")?.mesh?.version;
  t.program.send(L, "raise", { x: 0, z: 10, radius: 3, amount: 2 });
  await run(2);
  assert.equal((await height(0, 10)).y, 2, "a corner raised by 2");
  assert.notEqual(frames.at(-1)?.objects.find((o) => o.id === "land/terrain")?.mesh?.version, before);
  await t.request({ thing: "physics", component: "world" }, "raycast", { origin: [0, 10, 9.99], direction: [0, -1, 0], reply: t.replyTo("ray") });
  assert.ok(Math.abs(((t.payloads("ray")[0] as { point: number[] }).point[1] as number) - 2) < 0.05, "the collider follows");
  const blade = frames.at(-1)?.objects.find((o) => o.id === "land/terrain/grass")?.instances?.[0];
  assert.ok(Math.abs(blade?.rotation?.[2] as number) > 0.2, `grass leans in a 3 m/s wind (${blade?.rotation})`);
});
