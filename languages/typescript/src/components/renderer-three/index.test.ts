// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { type BufferGeometry, type Camera, type Mesh, type MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, type Scene } from "three";
import { createTestProgram } from "../../framework/testing.js";
import { runRendererConformance, sampleObject } from "../../interfaces/renderer.testkit.js";
import { lineGeometry, RendererThree, type ThreeRendererLike } from "./index.js";

/** A stand-in for WebGLRenderer, so the scene sync runs with real three.js objects but no GPU. */
function fake() {
  const calls = { scene: undefined as Scene | undefined, camera: undefined as Camera | undefined, size: [0, 0], disposed: false };
  const renderer: ThreeRendererLike = {
    domElement: { tag: "canvas" },
    setSize: (w, h) => {
      calls.size = [w, h];
    },
    setPixelRatio: () => undefined,
    render: (scene, camera) => {
      calls.scene = scene;
      calls.camera = camera;
    },
    dispose: () => {
      calls.disposed = true;
    },
  };
  const appended: unknown[] = [];
  const container = {
    clientWidth: 800,
    clientHeight: 600,
    appendChild: (node: unknown) => appended.push(node),
    removeChild: (node: unknown) => appended.splice(appended.indexOf(node), 1),
  };
  return { renderer, calls, container, appended };
}

runRendererConformance("renderer-three", RendererThree, () => {
  const f = fake();
  return { container: f.container, pixelRatio: 1, createRenderer: () => f.renderer };
});

function setup() {
  const f = fake();
  const t = createTestProgram([
    { id: "r", components: [{ key: "renderer", type: RendererThree, props: { container: f.container, pixelRatio: 1, createRenderer: () => f.renderer } }] },
  ]);
  const R = { thing: "r", component: "renderer" };
  const meshes = () => (f.calls.scene?.children.filter((c) => (c as Mesh).isMesh) ?? []) as Mesh<BufferGeometry, MeshStandardMaterial>[];
  const frame = async (send: () => void) => {
    send();
    await t.program.whenIdle();
    t.program.tick(1 / 60);
  };
  return { ...f, t, R, meshes, frame };
}

test("renderer-three: adds the canvas to the container and follows its size", async () => {
  const { appended, calls, container, frame } = setup();
  await frame(() => undefined);
  assert.deepEqual(appended, [{ tag: "canvas" }]);
  assert.deepEqual(calls.size, [800, 600]);
  container.clientWidth = 400;
  await frame(() => undefined);
  assert.deepEqual(calls.size, [400, 600]);
});

test("renderer-three: meshes follow submissions by id with position, rotation, scale, colors, opacity", async () => {
  const { t, R, meshes, frame } = setup();
  await frame(() => {
    t.program.send(R, "submit", { object: sampleObject("a", { position: [1, 2, 3], rotation: [0.1, 0.2, 0.3], size: [2, 3, 4], color: "#00ff00", emissive: "#110000" }) });
    t.program.send(R, "submit", { object: sampleObject("b", { shape: "sphere", opacity: 0.25 }) });
  });
  const [a, b] = meshes();
  assert.ok(a && b);
  assert.deepEqual(a.position.toArray(), [1, 2, 3]);
  assert.deepEqual(a.rotation.toArray().slice(0, 3), [0.1, 0.2, 0.3]);
  assert.deepEqual(a.scale.toArray(), [2, 3, 4]);
  assert.equal(a.material.color.getHexString(), "00ff00");
  assert.equal(a.material.emissive.getHexString(), "110000");
  assert.equal(b.geometry.type, "SphereGeometry");
  assert.equal(b.material.transparent, true);
  await frame(() => t.program.send(R, "submit", { object: sampleObject("b", { shape: "cone" }) }));
  const after = meshes();
  assert.equal(after.length, 1);
  assert.equal(after[0], b, "the same id keeps the same mesh");
  assert.equal(after[0]?.geometry.type, "ConeGeometry");
});

test("renderer-three: camera and lights follow setCamera / setLight / removeLight", async () => {
  const { t, R, calls, frame } = setup();
  await frame(() => {
    t.program.send(R, "setCamera", { camera: { kind: "perspective", fov: 45, position: [0, -10, 20], target: [0, 0, 0] } });
    t.program.send(R, "setLight", { id: "sun", light: { kind: "directional", color: "#ffffff", intensity: 2, position: [1, 2, 3] } });
  });
  assert.ok(calls.camera instanceof PerspectiveCamera);
  assert.equal(calls.camera.fov, 45);
  assert.equal(calls.camera.aspect, 800 / 600);
  assert.equal(calls.scene?.children.filter((c) => (c as { isLight?: boolean }).isLight).length, 1);
  await frame(() => {
    t.program.send(R, "setCamera", { camera: { kind: "orthographic", height: 30, position: [0, 0, 10], target: [0, 0, 0] } });
    t.program.send(R, "removeLight", { id: "sun" });
  });
  assert.ok(calls.camera instanceof OrthographicCamera);
  assert.equal(calls.camera.top, 15);
  assert.equal(calls.scene?.children.filter((c) => (c as { isLight?: boolean }).isLight).length, 0);
});

test("renderer-three: destroy releases the renderer and removes the canvas", async () => {
  const { t, calls, appended, frame } = setup();
  await frame(() => undefined);
  t.program.end();
  assert.equal(calls.disposed, true);
  assert.deepEqual(appended, []);
});

test("renderer-three: waits for its containerSelector element, then draws in it", async () => {
  const { Window } = await import("happy-dom");
  const window = new Window();
  const document = window.document as unknown as Document;
  const original = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = document;
  try {
    const { createTestProgram } = await import("../../framework/testing.js");
    const canvas = document.createElement("canvas");
    let renders = 0;
    const fake = { domElement: canvas, setSize: () => undefined, setPixelRatio: () => undefined, render: () => void (renders += 1), dispose: () => undefined };
    const t = createTestProgram([{ id: "screen", components: [{ key: "renderer", type: RendererThree, props: { containerSelector: '[data-ui-id="view"]', createRenderer: () => fake } }] }]);
    t.program.tick(1 / 60);
    assert.equal(renders, 0);
    const view = document.createElement("div");
    view.dataset.uiId = "view";
    document.body.append(view);
    t.program.tick(1 / 60);
    assert.equal(renders, 1);
    assert.equal(canvas.parentElement, view);
  } finally {
    (globalThis as { document?: unknown }).document = original;
    await window.happyDOM.close();
  }
});

test("renderer-three: custom meshes get their own geometry with vertex colors, rebuilt only for a new version", async () => {
  const { t, R, meshes, frame } = setup();
  const mesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], colors: [1, 0, 0, 0, 1, 0, 0, 0, 1], version: "a" };
  await frame(() => t.program.send(R, "submit", { object: sampleObject("m", { shape: "mesh", mesh, color: "#ffffff" }) }));
  const first = meshes()[0];
  const geometry = first?.geometry;
  assert.equal(geometry?.getAttribute("position").count, 3);
  assert.equal(geometry?.getAttribute("color").count, 3);
  assert.equal(first?.material.vertexColors, true);
  await frame(() => t.program.send(R, "submit", { object: sampleObject("m", { shape: "mesh", mesh, color: "#ffffff" }) }));
  assert.equal(meshes()[0]?.geometry, geometry, "same version, same geometry");
  await frame(() => t.program.send(R, "submit", { object: sampleObject("m", { shape: "mesh", mesh: { ...mesh, version: "b" }, color: "#ffffff" }) }));
  assert.notEqual(meshes()[0]?.geometry, geometry);
});

test("renderer-three: a line keeps its corners (a straight piece per segment, a ball at each bend) and its thickness", () => {
  const r = 0.1;
  const square = [[0, 0, 0], [2, 0, 0], [2, 0, 2], [0, 0, 2], [0, 0, 0]];
  const g = lineGeometry(square, r);
  g.computeBoundingBox();
  const box = g.boundingBox;
  assert.ok(box);
  for (const [got, want] of [[box.min.x, -r], [box.max.x, 2 + r], [box.min.z, -r], [box.max.z, 2 + r], [box.min.y, -r], [box.max.y, r]] as const) {
    assert.ok(Math.abs(got - want) < 1e-6, `the corners are whole (${got} vs ${want})`);
  }
  // Every vertex lies within the radius of the path: nothing twisted or flattened at the bends.
  const position = g.getAttribute("position");
  const toSegment = (p: number[], a: number[], b: number[]) => {
    const ab = [0, 1, 2].map((i) => (b[i] as number) - (a[i] as number));
    const ap = [0, 1, 2].map((i) => (p[i] as number) - (a[i] as number));
    const dot = (u: number[], w: number[]) => [0, 1, 2].reduce((sum, i) => sum + (u[i] as number) * (w[i] as number), 0);
    const t = Math.max(0, Math.min(1, dot(ab, ap) / dot(ab, ab)));
    return Math.hypot(...[0, 1, 2].map((i) => (ap[i] as number) - t * (ab[i] as number)));
  };
  for (let i = 0; i < position.count; i++) {
    const p = [position.getX(i), position.getY(i), position.getZ(i)];
    const d = Math.min(...square.slice(1).map((b, k) => toSegment(p, square[k] as number[], b)));
    assert.ok(d < r + 1e-6, `vertex ${i} is ${d} from the path`);
  }
  // A straight line has no balls: two collinear pieces are just cylinders.
  const straight = lineGeometry([[0, 0, 0], [1, 0, 0], [2, 0, 0]], r);
  assert.equal(straight.getAttribute("position").count, 2 * lineGeometry([[0, 0, 0], [1, 0, 0]], r).getAttribute("position").count);
});
