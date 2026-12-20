// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { GrowAndFade } from "./index.js";

test("grows and fades the targets over the duration, then destroys the thing", async () => {
  const t = createTestProgram([{ id: "boom", components: [{ key: "fx", type: GrowAndFade, props: { duration: 1, fromScale: 1, toScale: 3, targets: [PROBE] } }] }]);
  t.program.tick(0.5);
  t.program.tick(0.5);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("setLook"), [
    { scale: 2, opacity: 0.5 },
    { scale: 3, opacity: 0 },
  ]);
  assert.ok(!t.program.thingIds().includes("boom"));
});
