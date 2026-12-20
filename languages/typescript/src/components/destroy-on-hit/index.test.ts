// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { DestroyOnHit } from "./index.js";

test("destroys its thing only for listed layers", async () => {
  const t = createTestProgram([{ id: "bullet", components: [{ key: "d", type: DestroyOnHit, props: { layers: ["enemy"] } }] }]);
  await t.request({ thing: "bullet", component: "d" }, "onHit", { otherLayer: "bullet" });
  assert.ok(t.program.thingIds().includes("bullet"));
  await t.request({ thing: "bullet", component: "d" }, "onHit", { otherLayer: "enemy" });
  assert.ok(!t.program.thingIds().includes("bullet"));
});
