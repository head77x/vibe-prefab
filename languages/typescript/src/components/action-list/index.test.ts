// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { Button } from "../button/index.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { ActionList } from "./index.js";

const ACTIONS = { thing: "actions", component: "actions" };
const setup = () =>
  controlHarness(UiMemory, [
    {
      id: "actions",
      components: [
        {
          key: "actions",
          type: ActionList,
          props: { actions: [{ name: "save", caption: "Save", shortcut: "Ctrl+S", controls: ["saveButton"] }, { name: "open", handler: { ...PROBE_HANDLER, action: "openFile" } }], onExecute: PROBE_HANDLER },
        },
      ],
    },
    { id: "saveButton", components: [{ key: "control", type: Control }, { key: "button", type: Button, props: { caption: "Save", onClick: { ...ACTIONS, action: "execute", payload: { name: "save" } } } }] },
  ]);

test("action-list: buttons, shortcuts, and handlers run actions", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.dispatch("saveButton", "click");
  await h.dispatch("@root", "keydown", { key: "s", ctrl: true });
  await h.call("actions", "actions", "execute", { name: "open" });
  assert.deepEqual(h.handled("onExecute"), [{ sender: "actions", name: "save", checked: false }, { sender: "actions", name: "save", checked: false }]);
  assert.deepEqual(h.handled("openFile"), [{ sender: "actions", name: "open", checked: false }]);
});

test("action-list: a disabled action does not run, and its linked controls follow it", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.call("actions", "actions", "setActionEnabled", { name: "save", enabled: false });
  await h.call("actions", "actions", "setActionHint", { name: "save", hint: "Nothing to save" });
  await h.dispatch("@root", "keydown", { key: "s", ctrl: true });
  assert.equal(h.handled("onExecute").length, 0);
  const el = await h.inspect("saveButton");
  assert.deepEqual([el?.attrs.disabled, el?.attrs.title], ["", "Nothing to save"]);
  await h.call("actions", "actions", "getAction", { name: "save", reply: h.t.replyTo("a") });
  assert.deepEqual(h.handled("a")[0], { action: { name: "save", caption: "Save", shortcut: "Ctrl+S", controls: ["saveButton"], enabled: false, hint: "Nothing to save" } });
  await h.call("actions", "actions", "getAction", { name: "nope", reply: h.t.replyTo("missing") });
  assert.match(String(h.handled("missing")[0]?.error), /no action/);
});
