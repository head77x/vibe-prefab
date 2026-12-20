// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram, PROBE } from "../framework/testing.js";
import { SCENE_SHAPES, type SceneObject } from "./renderer.js";

const R = { thing: "screen", component: "renderer" };

export const sampleObject = (id: string, extra: Partial<SceneObject> = {}): SceneObject => ({
  id,
  shape: "box",
  size: [1, 1, 1],
  color: "#ff6633",
  position: [0, 0, 0],
  ...extra,
});

/**
 * Shared conformance tests for the renderer interface. `props` gives a fresh renderer;
 * the suite adds `listeners: [probe]` so it can see each draw.
 */
/** One triangle, for tests that need a mesh. */
export const TRIANGLE = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], version: "tri" };

export function runRendererConformance(name: string, type: ComponentClass, props: () => Record<string, unknown>): void {
  const setup = () => createTestProgram([{ id: "screen", components: [{ key: "renderer", type, props: { ...props(), listeners: [PROBE] } }] }]);
  const drawn = (t: ReturnType<typeof setup>) => t.payloads("onDrawn").map((p) => p.objects);

  test(`${name}: draws what was submitted during the previous tick, then starts over`, async () => {
    const t = setup();
    t.program.tick(1 / 60);
    for (const object of [sampleObject("a"), sampleObject("b", { shape: "sphere", opacity: 0.5, emissive: "#222222" })]) {
      t.program.send(R, "submit", { object });
    }
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    t.program.tick(1 / 60);
    await t.program.whenIdle();
    assert.deepEqual(drawn(t), [0, 2, 0]);
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: accepts every shape, cameras, lights, and background changes`, async () => {
    const t = setup();
    t.program.send(R, "setBackground", { color: "#101820" });
    t.program.send(R, "setCamera", { camera: { kind: "orthographic", height: 20, position: [0, 0, 10], target: [0, 0, 0] } });
    t.program.send(R, "setCamera", { camera: { kind: "perspective", fov: 45, position: [0, -10, 20], target: [0, 0, 0] } });
    t.program.send(R, "setLight", { id: "sun", light: { kind: "directional", color: "#ffffff", intensity: 2, position: [1, 2, 3] } });
    t.program.send(R, "setLight", { id: "sky", light: { kind: "ambient", color: "#8090c0", intensity: 1 } });
    t.program.send(R, "removeLight", { id: "sky" });
    for (const shape of SCENE_SHAPES) t.program.send(R, "submit", { object: sampleObject(shape, { shape, rotation: [0, 0, 1], ...(shape === "line" ? { points: [[0, 0, 0], [1, 1, 0], [2, 0, 0]], width: 0.1 } : {}), ...(shape === "mesh" ? { mesh: TRIANGLE } : {}) }) });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    await t.program.whenIdle();
    assert.deepEqual(drawn(t), [SCENE_SHAPES.length]);
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: an object may change shape under the same id`, async () => {
    const t = setup();
    t.program.send(R, "submit", { object: sampleObject("a") });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    t.program.send(R, "submit", { object: sampleObject("a", { shape: "cone" }) });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    await t.program.whenIdle();
    assert.deepEqual(drawn(t), [1, 1]);
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: textures, uv rectangles, billboards, unlit objects, lines, and instances`, async () => {
    const t = setup();
    const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    t.program.send(R, "submit", { object: sampleObject("sprite", { shape: "plane", texture: pixel, uv: [0, 0, 0.5, 0.5], billboard: true, unlit: true }) });
    t.program.send(R, "submit", { object: sampleObject("trail", { shape: "line", points: [[0, 0, 0], [1, 0, 0]], width: 0.2 }) });
    t.program.send(R, "submit", { object: sampleObject("sparks", { shape: "sphere", instances: [{ position: [0, 0, 0] }, { position: [1, 0, 0], scale: 0.5, color: "#ff0000" }, { position: [2, 0, 0], rotation: [0, 1, 0] }] }) });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    t.program.send(R, "submit", { object: sampleObject("sparks", { shape: "sphere", instances: Array.from({ length: 40 }, (_, i) => ({ position: [i, 0, 0] as [number, number, number] })) }) });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    await t.program.whenIdle();
    assert.deepEqual(drawn(t), [3, 1]);
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: custom meshes draw, keep their geometry by version, and are checked`, async () => {
    const t = setup();
    const quad = { positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], indices: [0, 1, 2, 0, 2, 3], colors: [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1], version: "v1" };
    t.program.send(R, "submit", { object: sampleObject("ground", { shape: "mesh", mesh: quad }) });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    t.program.send(R, "submit", { object: sampleObject("ground", { shape: "mesh", mesh: { ...quad, positions: quad.positions.map((v) => v * 2), version: "v2" } }) });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    t.program.send(R, "submit", { object: sampleObject("a", { shape: "mesh" }) });
    t.program.send(R, "submit", { object: sampleObject("b", { shape: "mesh", mesh: { ...quad, indices: [0, 1, 9] } }) });
    t.program.send(R, "submit", { object: sampleObject("c", { shape: "mesh", mesh: { ...quad, colors: [1, 0] } }) });
    await t.program.whenIdle();
    assert.equal(t.errors.length, 3);
    assert.ok(t.errors.every((e) => e instanceof TypeError));
    assert.deepEqual(drawn(t).slice(0, 2), [1, 1]);
  });

  test(`${name}: lines need points; instances and uv rectangles are checked`, async () => {
    const t = setup();
    t.program.send(R, "submit", { object: sampleObject("a", { shape: "line" }) });
    t.program.send(R, "submit", { object: sampleObject("b", { instances: [{ position: [0, 0] as never }] }) });
    t.program.send(R, "submit", { object: sampleObject("c", { uv: [0, 0, 1] as never }) });
    t.program.send(R, "submit", { object: sampleObject("d", { instances: [{ position: [0, 0, 0], color: "blue" }] }) });
    await t.program.whenIdle();
    assert.equal(t.errors.length, 4);
    assert.ok(t.errors.every((e) => e instanceof TypeError));
  });

  test(`${name}: pick finds the nearest object under a point of the view`, async () => {
    const t = setup();
    t.program.send(R, "setCamera", { camera: { kind: "perspective", fov: 50, position: [0, 0, 20], target: [0, 0, 0] } });
    t.program.send(R, "submit", { object: sampleObject("back", { size: [4, 4, 1], position: [0, 0, -5] }) });
    t.program.send(R, "submit", { object: sampleObject("front", { size: [1, 1, 1], position: [0, 0, 2] }) });
    t.program.send(R, "submit", { object: sampleObject("crowd", { instances: [{ position: [-6, 0, 0] }, { position: [6, 0, 0], scale: 2 }] }) });
    t.program.send(R, "submit", { object: sampleObject("wire", { shape: "line", points: [[-9, 3, 0], [9, 3, 0]], width: 1 }) });
    await t.program.whenIdle();
    t.program.tick(1 / 60);
    const half = Math.tan((50 * Math.PI) / 360) * 20; // half the view at z=0
    const u = (x: number) => 0.5 + x / (2 * half);
    for (const [x, y] of [[0.5, 0.5], [u(0.9), 0.5], [u(6), 0.5], [u(-6), 0.5], [0.5, 0.5 - 3 / (2 * half)], [0.02, 0.02]]) t.program.send(R, "pick", { x, y, aspect: 1, reply: t.replyTo("onPick") });
    t.program.send(R, "pick", { x: Number.NaN, y: 0, reply: t.replyTo("onPick") });
    await t.program.whenIdle();
    const hits = t.payloads("onPick").map((p) => (p.hit ? `${p.id}${p.instance === undefined ? "" : `#${p.instance}`}` : "-"));
    assert.deepEqual(hits, ["front", "back", "crowd#1", "crowd#0", "-", "-"]);
    const first = t.payloads("onPick")[0] as { point: number[]; distance: number };
    assert.ok(Math.abs((first.point[2] as number) - 2.5) < 1e-6 && Math.abs(first.distance - 17.5) < 1e-6);
    assert.equal(t.errors.length, 1);
  });

  test(`${name}: invalid objects, cameras, lights, and colors raise TypeErrors`, async () => {
    const t = setup();
    t.program.send(R, "submit", { object: sampleObject("a", { shape: "teapot" as never }) });
    t.program.send(R, "submit", { object: sampleObject("b", { position: [0, Number.NaN, 0] }) });
    t.program.send(R, "submit", { object: sampleObject("c", { opacity: 2 }) });
    t.program.send(R, "setCamera", { camera: { kind: "fisheye", position: [0, 0, 0], target: [0, 0, 0] } });
    t.program.send(R, "setLight", { id: "x", light: { kind: "spot", color: "#ffffff", intensity: 1 } });
    t.program.send(R, "setBackground", { color: "red" });
    await t.program.whenIdle();
    assert.equal(t.errors.length, 6);
    assert.ok(t.errors.every((e) => e instanceof TypeError));
  });
}
