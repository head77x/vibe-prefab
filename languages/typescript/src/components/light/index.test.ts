// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { validateSceneLight } from "../../interfaces/renderer.js";
import { Light } from "./index.js";

test("adds its light at start and removes it when destroyed", async () => {
  const t = createTestProgram([{ id: "sun", components: [{ key: "light", type: Light, props: { intensity: 2, renderer: PROBE } }] }]);
  await t.program.whenIdle();
  const added = t.payloads("setLight")[0] as { id: string; light: unknown };
  validateSceneLight(added.light);
  assert.equal(added.id, "sun/light");
  t.program.destroyThing("sun");
  await t.program.whenIdle();
  assert.deepEqual(t.received.at(-1), { action: "removeLight", payload: { id: "sun/light" } });
});
