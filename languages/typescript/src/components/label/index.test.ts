// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Label } from "./index.js";

test("label: shows its caption, placed and wrapped as asked", async () => {
  const h = controlHarness(UiMemory, [{ id: "l", components: [{ key: "label", type: Label, props: { caption: "Name:", alignment: "right", wordWrap: true } }] }]);
  await h.t.program.whenIdle();
  let el = await h.inspect("l");
  assert.equal(el?.text, "Name:");
  assert.equal(el?.style["justify-content"], "flex-end");
  assert.equal(el?.style["white-space"], "normal");
  await h.call("l", "label", "setCaption", { caption: "Your name:" });
  el = await h.inspect("l");
  assert.equal(el?.text, "Your name:");
});

test("label: href makes a link label, and clicks reach OnClick", async () => {
  const h = controlHarness(UiMemory, [{ id: "l", components: [{ key: "label", type: Label, props: { caption: "Docs", href: "https://example.com", onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const el = await h.inspect("l");
  assert.equal(el?.nodes[0]?.tag, "a");
  assert.equal(el?.nodes[0]?.attrs?.href, "https://example.com");
  await h.dispatch("l", "click");
  assert.deepEqual(h.handled("onClick"), [{ sender: "l" }]);
});
