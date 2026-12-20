// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { SpawnOnDeath } from "./index.js";

test("spawns the prefab where the thing was", async () => {
  const t = createTestProgram([{ id: "e", components: [{ key: "transform", type: Transform, props: { x: 2, y: 3 } }, { key: "boom", type: SpawnOnDeath, props: { prefab: "fx" } }] }]);
  t.program.registerPrefab("fx", { components: [{ key: "transform", type: Transform }] });
  await t.request({ thing: "e", component: "boom" }, "onDeath");
  const fx = t.program.thingIds().find((id) => id.startsWith("fx")) as string;
  await t.request({ thing: fx, component: "transform" }, "getPose", { reply: t.replyTo("pose") });
  assert.deepEqual([t.payloads("pose")[0]?.x, t.payloads("pose")[0]?.y], [2, 3]);
});
