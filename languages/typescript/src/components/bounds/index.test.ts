// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { Bounds } from "./index.js";

const thing = (id: string, x: number, onExit: "clamp" | "destroy") => ({
  id,
  components: [
    { key: "transform", type: Transform, props: { x, y: 20 } },
    { key: "bounds", type: Bounds, props: { minX: -5, maxX: 5, minY: -5, maxY: 5, onExit } },
  ],
});

test("clamp holds the thing at the edge; destroy removes it once outside", async () => {
  const t = createTestProgram([thing("held", 9, "clamp"), thing("gone", 0, "destroy"), thing("inside", 0, "clamp")]);
  t.program.tick(1 / 60);
  await t.request({ thing: "held", component: "transform" }, "getPose", { reply: t.replyTo("pose") });
  assert.deepEqual([t.payloads("pose")[0]?.x, t.payloads("pose")[0]?.y], [5, 5]);
  assert.deepEqual(t.program.thingIds(), ["probe", "held", "inside"]);
});
