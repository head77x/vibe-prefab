// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { RadioGroup } from "./index.js";

test("radio-group: shows items in columns and reports the pick", async () => {
  const h = controlHarness(UiMemory, [{ id: "g", components: [{ key: "group", type: RadioGroup, props: { caption: "Size", items: ["S", "M", "L"], itemIndex: 1, columns: 3, onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const el = await h.inspect("g");
  assert.equal(el?.tag, "fieldset");
  assert.match(el?.nodes[1]?.attrs?.style ?? "", /grid-template-columns:repeat\(3, minmax\(0, 1fr\)\)/);
  assert.equal(el?.nodes[0]?.text, "Size");
  assert.equal(el?.nodes[1]?.children?.length, 3);
  await h.dispatch("g", "change", { data: { index: "2" } });
  assert.deepEqual(h.handled("onClick"), [{ sender: "g", itemIndex: 2, item: "L" }]);
  await h.call("g", "group", "setItems", { items: ["Yes", "No"], itemIndex: 0 });
  assert.equal((await h.inspect("g"))?.nodes[1]?.children?.length, 2);
});
