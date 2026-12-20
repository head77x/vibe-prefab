// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Viewport3d } from "./index.js";

test("viewport-3d: makes the place a renderer draws in, and reports pointer positions", async () => {
  const h = controlHarness(UiMemory, [{ id: "view", components: [{ key: "viewport", type: Viewport3d, props: { color: "#111", onMouseDown: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const el = await h.inspect("view");
  assert.deepEqual([el?.attrs.class, el?.style.background], ["pc-viewport", "#111"]);
  await h.dispatch("view", "pointerdown", { x: 12, y: 34, button: 0 });
  assert.deepEqual(h.handled("onMouseDown"), [{ sender: "view", x: 12, y: 34, button: 0 }]);
});
