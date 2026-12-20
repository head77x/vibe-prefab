// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { createTestProgram } from "../../framework/testing.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { LineRenderer } from "./index.js";

test("line-renderer: draws points (local or world, looped), and trails behind a moving Thing", async () => {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames } }] },
    { id: "beam", components: [{ key: "transform", type: Transform, props: { x: 10 } }, { key: "line", type: LineRenderer, props: { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], useWorldSpace: false, loop: true, width: 0.2, color: "#ff0000" } }] },
    { id: "comet", components: [{ key: "transform", type: Transform }, { key: "trail", type: LineRenderer, props: { trail: true, trailTime: 0.5, minVertexDistance: 0.05 } }] },
  ]);
  for (let i = 0; i < 60; i++) {
    t.program.send({ thing: "comet", component: "transform" }, "moveBy", { dx: 0.1 });
    t.program.tick(1 / 60);
  }
  await t.program.whenIdle();
  t.program.tick(1 / 60);
  const objects = frames.at(-1)?.objects ?? [];
  const beam = objects.find((o) => o.id === "beam/line");
  assert.deepEqual(beam?.points, [[10, 0, 0], [11, 0, 0], [11, 1, 0], [10, 0, 0]]);
  assert.deepEqual([beam?.shape, beam?.width, beam?.color], ["line", 0.2, "#ff0000"]);
  const trail = objects.find((o) => o.id === "comet/trail");
  const xs = (trail?.points ?? []).map((p) => p[0]);
  assert.ok(xs.length > 20 && xs.length < 40, `a half-second trail (${xs.length} points)`);
  assert.ok((xs.at(-1) as number) - (xs[0] as number) < 3.2, "older points are dropped");
});
