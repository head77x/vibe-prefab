// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { MessageDialog } from "./index.js";

test("message-dialog: shows over the page and answers the pressed button", async () => {
  const h = controlHarness(UiMemory, [{ id: "msg", components: [{ key: "dialog", type: MessageDialog, props: { onClose: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("msg"))?.layout.visible, false);
  await h.call("msg", "dialog", "show", { message: "Save changes?", kind: "confirm", buttons: ["Yes", "No", "Cancel"], reply: h.t.replyTo("answer") });
  const el = await h.inspect("msg");
  assert.deepEqual([el?.layout.visible, el?.layout.align], [true, "client"]);
  assert.match(el?.text ?? "", /Save changes\?YesNoCancel/);
  await h.dispatch("msg", "click", { data: { button: "No" } });
  assert.deepEqual(h.handled("answer"), [{ button: "No", value: "" }]);
  assert.deepEqual(h.handled("onClose"), [{ sender: "msg", button: "No", value: "" }]);
  assert.equal((await h.inspect("msg"))?.layout.visible, false);
});

test("message-dialog: input boxes, Enter and Escape, and waiting requests", async () => {
  const h = controlHarness(UiMemory, [{ id: "msg", components: [{ key: "dialog", type: MessageDialog }] }]);
  await h.t.program.whenIdle();
  await h.call("msg", "dialog", "show", { message: "Name?", input: "Ada", buttons: ["OK", "Cancel"], reply: h.t.replyTo("first") });
  await h.call("msg", "dialog", "show", { message: "Second", reply: h.t.replyTo("second") });
  await h.dispatch("msg", "input", { value: "Grace" });
  await h.dispatch("msg", "keydown", { key: "Enter" });
  assert.deepEqual(h.handled("first"), [{ button: "OK", value: "Grace" }]);
  assert.match((await h.inspect("msg"))?.text ?? "", /Second/);
  await h.dispatch("msg", "keydown", { key: "Escape" });
  assert.deepEqual(h.handled("second"), [{ button: "OK", value: "" }]);
  assert.equal((await h.inspect("msg"))?.layout.visible, false);
});
