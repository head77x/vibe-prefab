// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { Bounty } from "./index.js";

test("adds its points to the score keeper when its thing dies", async () => {
  const t = createTestProgram([{ id: "e", components: [{ key: "bounty", type: Bounty, props: { points: 300, scoreKeeper: PROBE } }] }]);
  await t.request({ thing: "e", component: "bounty" }, "onDeath");
  assert.deepEqual(t.payloads("add"), [{ points: 300 }]);
});
