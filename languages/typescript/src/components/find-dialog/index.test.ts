// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { FindDialog } from "./index.js";

test("find-dialog: collects what to find and replace and reports it", async () => {
  const h = controlHarness(UiMemory, [{ id: "find", components: [{ key: "find", type: FindDialog, props: { replace: true, onFind: PROBE_HANDLER, onReplace: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("find"))?.layout.visible, false);
  await h.call("find", "find", "execute");
  assert.equal((await h.inspect("find"))?.layout.visible, true);
  await h.dispatch("find", "input", { value: "TButton", data: { field: "findText" } });
  await h.dispatch("find", "input", { value: "Button", data: { field: "replaceText" } });
  await h.dispatch("find", "change", { checked: true, data: { field: "matchCase" } });
  await h.dispatch("find", "keydown", { key: "Enter" });
  await h.dispatch("find", "click", { data: { button: "replaceAll" } });
  assert.deepEqual(h.handled("onFind"), [{ sender: "find", findText: "TButton", matchCase: true, wholeWord: false, up: false }]);
  assert.deepEqual(h.handled("onReplace"), [{ sender: "find", findText: "TButton", matchCase: true, wholeWord: false, up: false, replaceText: "Button", all: true }]);
  await h.dispatch("find", "keydown", { key: "Escape" });
  assert.equal((await h.inspect("find"))?.layout.visible, false);
});
