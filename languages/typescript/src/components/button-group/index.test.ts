// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { ButtonGroup } from "./index.js";

const buttons = [
  { name: "new", caption: "New", icon: "📄", category: "File" },
  { name: "sep", kind: "separator" },
  { name: "left", caption: "Left", kind: "check", group: "align", down: true, category: "Format" },
  { name: "right", caption: "Right", kind: "check", group: "align" },
  { name: "bold", caption: "Bold", kind: "check" },
];

test("button-group: one OnClick for every button; check buttons toggle and groups exclude", async () => {
  const h = controlHarness(UiMemory, [{ id: "tb", components: [{ key: "buttons", type: ButtonGroup, props: { buttons, onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const nodes = (await h.inspect("tb"))?.nodes ?? [];
  assert.deepEqual(nodes.map((n) => n.tag), ["h4", "button", "hr", "h4", "button", "button", "button"]);
  await h.dispatch("tb", "click", { data: { name: "new" } });
  await h.dispatch("tb", "click", { data: { name: "right" } });
  await h.dispatch("tb", "click", { data: { name: "bold" } });
  await h.dispatch("tb", "click", { data: { name: "bold" } });
  assert.deepEqual(h.handled("onClick").map((p) => [p.name, p.down]), [["new", false], ["right", true], ["bold", true], ["bold", false]]);
  const pressed = ((await h.inspect("tb"))?.nodes ?? []).filter((n) => n.attrs?.["aria-pressed"] === "true").map((n) => n.attrs?.["data-name"]);
  assert.deepEqual(pressed, ["right"]);
});

test("button-group: disabled buttons do nothing; icons only without captions", async () => {
  const h = controlHarness(UiMemory, [{ id: "tb", components: [{ key: "buttons", type: ButtonGroup, props: { buttons, showCaptions: false, onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  await h.call("tb", "buttons", "setButtonEnabled", { name: "new", enabled: false });
  await h.dispatch("tb", "click", { data: { name: "new" } });
  assert.equal(h.handled("onClick").length, 0);
  const first = (await h.inspect("tb"))?.nodes.find((n) => n.tag === "button");
  assert.deepEqual([first?.attrs?.disabled, first?.attrs?.title, first?.children?.length], ["", "New", 1]);
});
