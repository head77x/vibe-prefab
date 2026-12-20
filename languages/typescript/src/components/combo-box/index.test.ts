// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { ComboBox } from "./index.js";

test("combo-box: a drop-down list picks by index", async () => {
  const h = controlHarness(UiMemory, [{ id: "c", components: [{ key: "combo", type: ComboBox, props: { items: ["Red", "Green"], itemIndex: 0, onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const select = (await h.inspect("c"))?.nodes[0];
  assert.equal(select?.tag, "select");
  assert.equal(select?.children?.length, 2);
  await h.dispatch("c", "change", { value: "1" });
  assert.deepEqual(h.handled("onChange"), [{ sender: "c", itemIndex: 1, text: "Green" }]);
  await h.call("c", "combo", "setText", { text: "Red" });
  assert.equal((await h.inspect("c"))?.value, "0");
});

test("combo-box: dropDown style accepts typed text and suggests the items", async () => {
  const h = controlHarness(UiMemory, [{ id: "c", components: [{ key: "combo", type: ComboBox, props: { style: "dropDown", items: ["Delphi", "C++Builder"], onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const nodes = (await h.inspect("c"))?.nodes;
  assert.deepEqual(nodes?.map((n) => n.tag), ["input", "datalist"]);
  await h.dispatch("c", "input", { value: "Delphi" });
  await h.dispatch("c", "input", { value: "Lazarus" });
  assert.deepEqual(h.handled("onChange"), [{ sender: "c", itemIndex: 0, text: "Delphi" }, { sender: "c", itemIndex: -1, text: "Lazarus" }]);
});
