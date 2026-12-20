// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { CheckBox } from "./index.js";

test("check-box: clicks and toggle fire OnClick; setChecked does not", async () => {
  const h = controlHarness(UiMemory, [{ id: "c", components: [{ key: "check", type: CheckBox, props: { caption: "Remember me", onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("c"))?.text, "Remember me");
  await h.dispatch("c", "change", { checked: true });
  await h.call("c", "check", "toggle");
  await h.call("c", "check", "setChecked", { checked: true });
  assert.deepEqual(h.handled("onClick"), [{ sender: "c", checked: true }, { sender: "c", checked: false }]);
  assert.equal((await h.inspect("c"))?.checked, true);
});

test("check-box: kind switch is a toggle switch (TToggleSwitch)", async () => {
  const h = controlHarness(UiMemory, [{ id: "s", components: [{ key: "check", type: CheckBox, props: { kind: "switch", checked: true } }] }]);
  await h.t.program.whenIdle();
  const input = (await h.inspect("s"))?.nodes[0];
  assert.equal(input?.attrs?.role, "switch");
  assert.equal(input?.attrs?.checked, "");
});
