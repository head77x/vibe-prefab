// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { cameraRay, projectPoint, type SceneCamera, type SceneFrame } from "../../interfaces/renderer.js";
import { runRendererConformance, sampleObject } from "../../interfaces/renderer.testkit.js";
import { RendererMemory } from "./index.js";

runRendererConformance("renderer-memory", RendererMemory, () => ({}));

test("renderer-memory: records each frame with the current camera, lights, and background", async () => {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([{ id: "r", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 2 } }] }]);
  const R = { thing: "r", component: "renderer" };
  t.program.send(R, "setBackground", { color: "#123456" });
  t.program.send(R, "submit", { object: sampleObject("a") });
  t.program.send(R, "submit", { object: sampleObject("a", { color: "#00ff00" }) });
  await t.program.whenIdle();
  for (let i = 0; i < 3; i++) t.program.tick(1 / 60);
  assert.equal(frames.length, 2, "keep limits the history");
  t.program.send(R, "submit", { object: sampleObject("b") });
  await t.program.whenIdle();
  t.program.tick(1 / 60);
  const last = frames.at(-1) as SceneFrame;
  assert.equal(last.background, "#123456");
  assert.deepEqual(last.objects.map((o) => o.id), ["b"]);
});

test("projectPoint finds where a point shows in the view, the inverse of cameraRay", () => {
  const cameras: SceneCamera[] = [
    { kind: "perspective", fov: 50, position: [6, 5, 9], target: [0, 0.5, 0] },
    { kind: "orthographic", height: 12, position: [0, 20, 0.001], target: [0, 0, 0] },
  ];
  for (const camera of cameras) {
    for (const [u, v] of [[0.5, 0.5], [0.2, 0.8], [0.9, 0.1]] as const) {
      const ray = cameraRay(camera, 1.6, u, v);
      const point = ray.direction.map((d, i) => (ray.origin[i] as number) + d * 7) as [number, number, number];
      const p = projectPoint(camera, 1.6, point);
      assert.ok(Math.abs(p.u - u) < 1e-9 && Math.abs(p.v - v) < 1e-9 && p.depth > 0, `${camera.kind} ${u},${v}: ${JSON.stringify(p)}`);
    }
  }
});
