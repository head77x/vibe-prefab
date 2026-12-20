// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { StatusBar } from "./index.js";

test("status-bar: panels or simple text, and clicks on panels", async () => {
  const h = controlHarness(UiMemory, [{ id: "s", components: [{ key: "status", type: StatusBar, props: { panels: [{ text: "Ready", width: 80 }, { text: "" }], onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  await h.call("s", "status", "setPanel", { index: 1, text: "Line 3" });
  const nodes = (await h.inspect("s"))?.nodes;
  assert.deepEqual(nodes?.map((n) => n.text), ["Ready", "Line 3"]);
  assert.equal(nodes?.[1]?.attrs?.["data-fill"], "");
  await h.dispatch("s", "click", { data: { index: "1" } });
  assert.deepEqual(h.handled("onClick"), [{ sender: "s", index: 1, text: "Line 3" }]);
  await h.call("s", "status", "setPanels", { panels: [] });
  await h.call("s", "status", "setText", { text: "Saved" });
  assert.equal((await h.inspect("s"))?.text, "Saved");
});
