// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { applyMask, Edit } from "./index.js";

test("edit: typing fires OnChange, Enter fires OnSubmit", async () => {
  const h = controlHarness(UiMemory, [{ id: "e", components: [{ key: "edit", type: Edit, props: { placeholder: "Search", kind: "search", label: "Find", onChange: PROBE_HANDLER, onSubmit: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const el = await h.inspect("e");
  assert.deepEqual(el?.nodes.map((n) => n.tag), ["span", "input"]);
  assert.equal(el?.nodes[1]?.attrs?.placeholder, "Search");
  assert.equal(el?.nodes[1]?.attrs?.type, "search");
  await h.dispatch("e", "input", { value: "delphi" });
  await h.dispatch("e", "keydown", { key: "Enter" });
  assert.deepEqual(h.handled("onChange"), [{ sender: "e", text: "delphi" }]);
  assert.deepEqual(h.handled("onSubmit"), [{ sender: "e", text: "delphi" }]);
});

test("edit: setText, clear, and number limits", async () => {
  const h = controlHarness(UiMemory, [{ id: "n", components: [{ key: "edit", type: Edit, props: { kind: "number", min: 0, max: 10, step: 2 } }] }]);
  await h.t.program.whenIdle();
  const input = (await h.inspect("n"))?.nodes[0];
  assert.deepEqual([input?.attrs?.min, input?.attrs?.max, input?.attrs?.step], ["0", "10", "2"]);
  await h.call("n", "edit", "setText", { text: "4" });
  assert.equal((await h.inspect("n"))?.value, "4");
  await h.call("n", "edit", "clear");
  assert.equal((await h.inspect("n"))?.value, "");
});

test("edit: autocomplete and inputMode are drawn on the input", async () => {
  const h = controlHarness(UiMemory, [{ id: "otp", components: [{ key: "edit", type: Edit, props: { kind: "text", autocomplete: "one-time-code", inputMode: "numeric", maxLength: 6 } }] }]);
  await h.t.program.whenIdle();
  const input = (await h.inspect("otp"))?.nodes[0];
  assert.equal(input?.attrs?.autocomplete, "one-time-code");
  assert.equal(input?.attrs?.inputmode, "numeric");
  assert.equal(input?.attrs?.maxlength, "6");
});

test("edit: a mask formats what is typed (TMaskEdit)", async () => {
  assert.equal(applyMask("000-0000-0000", "01012345678"), "010-1234-5678");
  assert.equal(applyMask("000-0000-0000", "010-12"), "010-12");
  assert.equal(applyMask("LL-00", "ab12"), "ab-12");
  assert.equal(applyMask("00/00", "1x2"), "12");
  const h = controlHarness(UiMemory, [{ id: "p", components: [{ key: "edit", type: Edit, props: { mask: "000-0000", onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  await h.dispatch("p", "input", { value: "1234567" });
  assert.equal(h.handled("onChange")[0]?.text, "123-4567");
  assert.equal((await h.inspect("p"))?.value, "123-4567");
});
