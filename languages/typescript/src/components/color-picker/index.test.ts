// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { ColorPicker } from "./index.js";

test("color-picker: picks colors and reports them", async () => {
  const h = controlHarness(UiMemory, [{ id: "c", components: [{ key: "color", type: ColorPicker, props: { color: "#336699", onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.deepEqual((await h.inspect("c"))?.nodes[0]?.attrs, { type: "color", value: "#336699", "aria-label": "Color" });
  await h.dispatch("c", "input", { value: "#ff0000" });
  assert.deepEqual(h.handled("onChange"), [{ sender: "c", color: "#ff0000" }]);
  await h.call("c", "color", "setColor", { color: "#00ff00" });
  assert.equal((await h.inspect("c"))?.value, "#00ff00");
});
