// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { CheckBox } from "../check-box/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { ToggleGroup } from "./index.js";

const setup = (props: Record<string, unknown> = {}) => {
  const onClick = { thing: "group", component: "toggles", action: "onToggle" };
  return controlHarness(UiMemory, [
    ...["low", "mid", "high"].map((id) => ({ id, components: [{ key: "check-box", type: CheckBox, props: { caption: id, onClick } }] })),
    { id: "group", components: [{ key: "toggles", type: ToggleGroup, props: { toggles: ["low", "mid", "high"], active: "mid", onValueChanged: PROBE_HANDLER, ...props } }] },
  ]);
};
const checked = async (h: ReturnType<typeof setup>) => Promise.all(["low", "mid", "high"].map(async (id) => (await h.inspect(id))?.checked));

test("toggle-group: one check box at a time; the active one stays on", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  assert.deepEqual(await checked(h), [false, true, false]);
  await h.dispatch("high", "change", { checked: true });
  assert.deepEqual(await checked(h), [false, false, true]);
  await h.dispatch("high", "change", { checked: false });
  assert.deepEqual(await checked(h), [false, false, true]);
  await h.call("group", "toggles", "setActive", { toggle: "low" });
  await h.call("group", "toggles", "getActive", { reply: h.t.replyTo("active") });
  assert.deepEqual(await checked(h), [true, false, false]);
  assert.deepEqual(h.handled("active"), [{ active: "low" }]);
  assert.deepEqual(h.handled("onValueChanged"), [{ sender: "group", active: "high" }, { sender: "group", active: "low" }]);
});

test("toggle-group: allowSwitchOff lets the person turn the active one off; setAllTogglesOff always can", async () => {
  const h = setup({ allowSwitchOff: true });
  await h.t.program.whenIdle();
  await h.dispatch("mid", "change", { checked: false });
  assert.deepEqual(await checked(h), [false, false, false]);
  await h.dispatch("low", "change", { checked: true });
  await h.call("group", "toggles", "setAllTogglesOff");
  assert.deepEqual(await checked(h), [false, false, false]);
  assert.deepEqual(h.handled("onValueChanged").map((p) => p.active), ["", "low", ""]);
});
