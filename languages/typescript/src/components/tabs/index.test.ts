// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Tabs } from "./index.js";

test("tabs: one page per tab; clicking a tab shows its page", async () => {
  const page = (id: string) => ({ id, components: [{ key: "control", type: Control, props: { parent: "tabs" } }] });
  const h = controlHarness(UiMemory, [
    { id: "tabs", components: [{ key: "control", type: Control, props: { width: 300, height: 200 } }, { key: "tabs", type: Tabs, props: { tabs: ["General", "Advanced"], onChange: PROBE_HANDLER } }] },
    page("general"),
    page("advanced"),
  ]);
  await h.t.program.whenIdle();
  const header = (await h.inspect("tabs"))?.nodes[0];
  assert.deepEqual(header?.children?.map((b) => (b as { text: string }).text), ["General", "Advanced"]);
  await h.dispatch("tabs", "click", { data: { tab: "1" } });
  assert.deepEqual(h.handled("onChange"), [{ sender: "tabs", tabIndex: 1, tab: "Advanced" }]);
  await h.t.request({ thing: "ui", component: "ui" }, "get", { id: "advanced", reply: h.t.replyTo("adv") });
  const adv = h.handled("adv")[0] as { visible: boolean; bounds: { top: number; height: number } };
  assert.equal(adv.visible, true);
  assert.deepEqual([adv.bounds.top, adv.bounds.height], [33, 167]);
});
