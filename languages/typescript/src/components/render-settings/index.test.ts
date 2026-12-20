// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { RenderSettings } from "./index.js";

test("render-settings: background, ambient light and fog reach the renderer, change with setProps, and go at destroy", async () => {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "scene", components: [{ key: "settings", type: RenderSettings, props: { background: "#102030", ambientIntensity: 0.4, fog: true, fogNear: 5, fogFar: 40 } }] },
  ]);
  const frame = async () => {
    await t.program.whenIdle();
    t.program.tick(0.016);
    await t.program.whenIdle();
    return frames.at(-1) as SceneFrame;
  };
  let f = await frame();
  assert.equal(f.background, "#102030");
  assert.deepEqual(f.lights, [{ kind: "ambient", color: "#ffffff", intensity: 0.4 }]);
  assert.deepEqual(f.fog, { color: "#1b2230", near: 5, far: 40 });
  t.program.send({ thing: "scene", component: "settings" }, "setProps", { fog: false, ambientIntensity: 0 });
  f = await frame();
  assert.deepEqual([f.fog, f.lights], [null, []]);
  t.program.send({ thing: "scene", component: "settings" }, "setProps", { fog: true, fogColor: "#ffffff" });
  assert.deepEqual((await frame()).fog, { color: "#ffffff", near: 5, far: 40 });
  t.program.destroyThing("scene");
  assert.equal((await frame()).fog, null);
});
