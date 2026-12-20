// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { BlinkOnDamage } from "./index.js";

test("blinks the targets while invincible and ends solid", async () => {
  const t = createTestProgram([{ id: "s", components: [{ key: "blink", type: BlinkOnDamage, props: { targets: [PROBE], rate: 10, dimOpacity: 0.2 } }] }]);
  await t.request({ thing: "s", component: "blink" }, "onDamaged", { invincible: 0.35 });
  for (let i = 0; i < 6; i++) t.program.tick(0.07);
  await t.program.whenIdle();
  const opacities = t.payloads("setLook").map((p) => p.opacity);
  assert.ok(opacities.includes(0.2) && opacities.includes(1));
  assert.equal(opacities.at(-1), 1);
});
