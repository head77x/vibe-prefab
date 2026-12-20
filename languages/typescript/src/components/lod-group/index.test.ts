// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { Camera } from "../camera/index.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { ShapeRenderer } from "../shape-renderer/index.js";
import { Transform } from "../transform/index.js";
import { LodGroup } from "./index.js";

test("lod-group: switches renderers by camera distance and culls beyond the last level", async () => {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "camera", components: [{ key: "camera", type: Camera, props: { position: [0, 0, 5] } }] },
    {
      id: "tree",
      components: [
        { key: "transform", type: Transform },
        { key: "high", type: ShapeRenderer, props: { shape: "sphere" } },
        { key: "low", type: ShapeRenderer, props: { shape: "box" } },
        { key: "lod", type: LodGroup, props: { levels: [{ distance: 10, renderers: ["high"] }, { distance: 30, renderers: ["low"] }] } },
      ],
    },
  ]);
  const shown = async (z: number) => {
    await t.request({ thing: "camera", component: "camera" }, "setView", { position: [0, 0, z] });
    for (let i = 0; i < 3; i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
    return (frames.at(-1)?.objects ?? []).map((o) => o.id);
  };
  assert.deepEqual(await shown(5), ["tree/high"]);
  assert.deepEqual(await shown(20), ["tree/low"]);
  assert.deepEqual(await shown(50), []);
  await t.request({ thing: "camera", component: "camera" }, "getView", { reply: t.replyTo("v") });
  assert.deepEqual(t.payloads("v")[0]?.position, [0, 0, 50]);
});
