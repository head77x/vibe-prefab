// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Random } from "./index.js";

async function numbers(seed: number, counts: number[]) {
  const t = createTestProgram([{ id: "r", components: [{ key: "random", type: Random, props: { seed } }] }]);
  for (const count of counts) await t.request({ thing: "r", component: "random" }, "next", { count, reply: t.replyTo("v") });
  return t.payloads("v").flatMap((p) => p.values as number[]);
}

test("the same seed gives the same sequence, in [0, 1), however it is requested", async () => {
  const a = await numbers(42, [3, 2]);
  assert.deepEqual(a, await numbers(42, [5]));
  assert.ok(a.every((v) => v >= 0 && v < 1));
  assert.notDeepEqual(a, await numbers(43, [5]));
});

test("numbers are spread roughly evenly", async () => {
  const values = await numbers(1, [10000]);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  assert.ok(Math.abs(mean - 0.5) < 0.02);
});
