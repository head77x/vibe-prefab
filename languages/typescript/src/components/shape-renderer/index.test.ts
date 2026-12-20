// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { validateSceneObject } from "../../interfaces/renderer.js";
import { Transform } from "../transform/index.js";
import { ShapeRenderer } from "./index.js";
import { AssetLibrary } from "../asset-library/index.js";

test("submits a valid scene object at the transform plus offset, with its look", async () => {
  const t = createTestProgram([
    {
      id: "ship",
      components: [
        { key: "transform", type: Transform, props: { x: 1, y: 2, rz: 0.5 } },
        { key: "wing", type: ShapeRenderer, props: { shape: "cone", size: [1, 2, 1], color: "#4fd1ff", offset: [0, -0.5, 0], renderer: PROBE } },
      ],
    },
  ]);
  t.program.tick(1 / 60);
  await t.request({ thing: "ship", component: "wing" }, "setLook", { opacity: 0.3, scale: 2 });
  t.program.tick(1 / 60);
  await t.program.whenIdle();
  const [first, second] = t.payloads("submit").map((p) => p.object as Record<string, unknown>);
  validateSceneObject(first);
  assert.deepEqual(first, {
    id: "ship/wing",
    shape: "cone",
    size: [1, 2, 1],
    color: "#4fd1ff",
    emissive: "#000000",
    opacity: 1,
    position: [1, 1.5, 0],
    rotation: [0, 0, 0.5],
  });
  assert.deepEqual([second?.opacity, second?.size], [0.3, [2, 4, 2]]);
});

test("shape-renderer: sprites — sheet frames as uv, flips, billboards, sorting, and hiding", async () => {
  const { spriteUv, ShapeRenderer: SR } = await import("./index.js");
  const { RendererMemory } = await import("../renderer-memory/index.js");
  const { Transform } = await import("../transform/index.js");
  const { createTestProgram } = await import("../../framework/testing.js");
  assert.deepEqual(spriteUv(0, 4, 2), [0, 0.5, 0.25, 1]);
  assert.deepEqual(spriteUv(5, 4, 2), [0.25, 0, 0.5, 0.5]);
  assert.deepEqual(spriteUv(0, 4, 2, true), [0.25, 0.5, 0, 1]);
  const frames: { objects: Record<string, unknown>[] }[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "hero", components: [{ key: "transform", type: Transform }, { key: "sprite", type: SR, props: { shape: "plane", texture: "hero.png", columns: 4, rows: 2, frame: 1, billboard: true, unlit: true, sortingOrder: 3 } }] },
  ]);
  t.program.tick(1 / 60);
  await t.program.whenIdle();
  t.program.tick(1 / 60);
  const o = frames.at(-1)?.objects[0] as { texture: string; uv: number[]; billboard: boolean; unlit: boolean; position: number[] };
  assert.deepEqual([o.texture, o.uv, o.billboard, o.unlit, o.position[2]], ["hero.png", [0.25, 0.5, 0.5, 1], true, true, 0.003]);
  await t.request({ thing: "hero", component: "sprite" }, "setSprite", { frame: 2, flipX: true });
  await t.request({ thing: "hero", component: "sprite" }, "setVisible", { visible: false });
  t.program.tick(1 / 60);
  await t.program.whenIdle();
  t.program.tick(1 / 60);
  assert.deepEqual(frames.at(-1)?.objects, []);
});

test("shape-renderer: an asset:<id> texture is drawn from the URL the asset library answers", async () => {
  const t = createTestProgram([
    { id: "assets", components: [{ key: "assets", type: AssetLibrary, props: { manifest: { version: "1", baseURL: "https://cdn.example.test/game/", assets: [{ id: "hero", url: "hero.png" }] } } }] },
    { id: "ship", components: [{ key: "transform", type: Transform }, { key: "look", type: ShapeRenderer, props: { shape: "plane", texture: "asset:hero", renderer: PROBE } }] },
  ]);
  t.program.tick(1 / 60);
  t.program.tick(1 / 60);
  await t.program.whenIdle();
  const [first] = t.payloads("submit").map((p) => p.object as Record<string, unknown>);
  assert.equal(t.payloads("submit").length, 1, "nothing is drawn until the texture's URL is known");
  assert.equal(first?.texture, "https://cdn.example.test/game/hero.png");
  assert.deepEqual(t.undelivered, []);
});
