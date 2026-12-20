// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Splitter } from "./index.js";

test("splitter: dragging resizes the target control, never below minSize", async () => {
  const h = controlHarness(UiMemory, [
    { id: "tree", components: [{ key: "control", type: Control, props: { align: "left", width: 150 } }] },
    { id: "split", components: [{ key: "control", type: Control, props: { align: "left", width: 4 } }, { key: "splitter", type: Splitter, props: { target: "tree", minSize: 40, onMoved: PROBE_HANDLER } }] },
    { id: "body", components: [{ key: "control", type: Control, props: { align: "client" } }] },
  ]);
  await h.t.program.whenIdle();
  await h.dispatch("split", "pointerdown", { x: 2, y: 10 });
  await h.dispatch("@root", "pointerdown", { x: 152, y: 10 });
  await h.dispatch("@root", "pointermove", { x: 202, y: 10 });
  await h.call("body", "control", "getBounds", { reply: h.t.replyTo("b") });
  assert.deepEqual((h.handled("b")[0] as { bounds: unknown }).bounds, { left: 204, top: 0, width: 820, height: 768 });
  await h.dispatch("@root", "pointermove", { x: 0, y: 10 });
  await h.dispatch("@root", "pointerup", { x: 0, y: 10 });
  assert.deepEqual(h.handled("onMoved"), [{ sender: "split", size: 40 }]);
  await h.dispatch("@root", "pointermove", { x: 400, y: 10 });
  assert.equal((await h.inspect("tree"))?.layout.width, 40);
});
