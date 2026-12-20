// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { RadioButton } from "./index.js";

test("radio-button: buttons of one group share a name; the picked one fires OnClick", async () => {
  const h = controlHarness(UiMemory, [
    { id: "a", components: [{ key: "radio", type: RadioButton, props: { caption: "A", group: "size", onClick: PROBE_HANDLER } }] },
    { id: "b", components: [{ key: "radio", type: RadioButton, props: { caption: "B", group: "size", checked: true, onClick: PROBE_HANDLER } }] },
  ]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("a"))?.nodes[0]?.attrs?.name, "size");
  assert.equal((await h.inspect("b"))?.nodes[0]?.attrs?.checked, "");
  await h.dispatch("a", "change", { checked: true });
  assert.deepEqual(h.handled("onClick"), [{ sender: "a", checked: true }]);
});
