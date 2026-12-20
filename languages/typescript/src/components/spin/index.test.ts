// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { Spin } from "./index.js";

test("rotates the transform by speed times dt", async () => {
  const t = createTestProgram([{ id: "a", components: [{ key: "transform", type: Transform }, { key: "spin", type: Spin, props: { speed: [1, 0, 2] } }] }]);
  t.program.tick(0.5);
  await t.request({ thing: "a", component: "transform" }, "getPose", { reply: t.replyTo("pose") });
  assert.equal(t.payloads("pose")[0]?.rx, 0.5);
  assert.equal(t.payloads("pose")[0]?.rz, 1);
});
