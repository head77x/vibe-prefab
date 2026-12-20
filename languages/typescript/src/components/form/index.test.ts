// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { Button } from "../button/index.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Form } from "./index.js";

const things = () => [
  { id: "dlg", components: [{ key: "control", type: Control, props: { width: 300, height: 200 } }, { key: "form", type: Form, props: { caption: "Settings", onClose: PROBE_HANDLER, onKeyDown: PROBE_HANDLER } }] },
  { id: "ok", components: [{ key: "control", type: Control, props: { parent: "dlg", align: "bottom", height: 30 } }, { key: "button", type: Button, props: { caption: "OK", modalResult: "ok", onClick: { thing: "dlg", component: "form", action: "close" } } }] },
];

test("form: draws a title bar and lays children out below it", async () => {
  const h = controlHarness(UiMemory, things());
  await h.t.program.whenIdle();
  const el = await h.inspect("dlg");
  assert.equal(el?.attrs.class, "pc-form");
  assert.equal(el?.attrs.role, "dialog");
  assert.match(el?.text ?? "", /Settings/);
  assert.equal(el?.container.padding?.top, 32);
  await h.call("ok", "control", "getBounds", { reply: h.t.replyTo("b") });
  assert.deepEqual((h.handled("b")[0] as { bounds: unknown }).bounds, { left: 0, top: 170, width: 300, height: 30 });
});

test("form: a button with a modal result closes it and OnClose reports the result", async () => {
  const h = controlHarness(UiMemory, things());
  await h.t.program.whenIdle();
  await h.dispatch("ok", "click");
  assert.deepEqual(h.handled("onClose"), [{ sender: "dlg", modalResult: "ok" }]);
  assert.equal((await h.inspect("dlg"))?.layout.visible, false);
  await h.call("dlg", "form", "showModal");
  const el = await h.inspect("dlg");
  assert.equal(el?.layout.visible, true);
  assert.equal(el?.attrs["data-modal"], "");
});

test("form: the close button cancels, and KeyPreview reports page keys", async () => {
  const h = controlHarness(UiMemory, things());
  await h.t.program.whenIdle();
  await h.dispatch("dlg", "click", { data: { close: "" } });
  assert.equal(h.handled("onClose")[0]?.modalResult, "cancel");
  await h.dispatch("@root", "keydown", { key: "s", ctrl: true });
  assert.deepEqual(h.handled("onKeyDown"), [{ sender: "dlg", key: "s", ctrl: true, shift: false, alt: false }]);
});
