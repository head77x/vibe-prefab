// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { validateSceneObject } from "../../interfaces/renderer.js";
import { Starfield } from "./index.js";

test("submits every star each tick, and stars scroll down", async () => {
  const t = createTestProgram([{ id: "sky", components: [{ key: "stars", type: Starfield, props: { count: 5, renderer: PROBE } }] }]);
  t.program.tick(0.01);
  t.program.tick(0.1);
  await t.program.whenIdle();
  const objects = t.payloads("submit").map((p) => p.object as { position: number[] });
  assert.equal(objects.length, 10);
  for (const o of objects) validateSceneObject(o);
  assert.ok((objects[5]?.position[1] as number) < (objects[0]?.position[1] as number));
});
