// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { validateSceneCamera } from "../../interfaces/renderer.js";
import { Camera } from "./index.js";

test("sets the renderer's camera and background at start", async () => {
  const t = createTestProgram([{ id: "cam", components: [{ key: "camera", type: Camera, props: { fov: 45, background: "#070b16", renderer: PROBE } }] }]);
  await t.program.whenIdle();
  validateSceneCamera(t.payloads("setCamera")[0]?.camera);
  assert.deepEqual(t.payloads("setBackground"), [{ color: "#070b16" }]);
});
