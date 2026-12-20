// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Menu, matchesShortcut } from "./index.js";

const items = [
  { caption: "File", items: [{ name: "open", caption: "Open…", shortcut: "Ctrl+O" }, { caption: "-" }, { name: "exit", caption: "Exit" }] },
  { caption: "View", items: [{ name: "grid", caption: "Grid", checked: false }, { name: "zoom", caption: "Zoom", items: [{ name: "zoomIn", caption: "In", shortcut: "Ctrl+Shift+=" }] }] },
];

test("menu: shortcuts match keys with their modifiers", () => {
  assert.equal(matchesShortcut("Ctrl+S", { key: "s", ctrl: true }), true);
  assert.equal(matchesShortcut("Ctrl+S", { key: "s" }), false);
  assert.equal(matchesShortcut("Ctrl+Shift+N", { key: "N", ctrl: true, shift: true }), true);
  assert.equal(matchesShortcut("F5", { key: "F5" }), true);
  assert.equal(matchesShortcut("Del", { key: "Delete" }), true);
});

test("menu: clicks and shortcuts name the item; disabled items and submenus do nothing", async () => {
  const h = controlHarness(UiMemory, [{ id: "m", components: [{ key: "menu", type: Menu, props: { items, onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const el = await h.inspect("m");
  assert.equal(el?.attrs.role, "menubar");
  assert.match(el?.text ?? "", /Open…Ctrl\+O/);
  await h.dispatch("m", "click", { data: { path: "0/2" } });
  await h.dispatch("m", "click", { data: { path: "1/1" } });
  await h.dispatch("@root", "keydown", { key: "o", ctrl: true });
  await h.call("m", "menu", "setItemEnabled", { name: "exit", enabled: false });
  await h.dispatch("m", "click", { data: { path: "0/2" } });
  await h.call("m", "menu", "setChecked", { name: "grid", checked: true });
  await h.call("m", "menu", "click", { name: "grid" });
  assert.deepEqual(h.handled("onClick").map((p) => [p.name, p.checked]), [["exit", false], ["open", false], ["grid", true]]);
});

test("menu: a popup menu shows at a point and closes after a pick or a press elsewhere", async () => {
  const h = controlHarness(UiMemory, [{ id: "pop", components: [{ key: "menu", type: Menu, props: { kind: "popup", items: [{ name: "copy", caption: "Copy" }], onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("pop"))?.layout.visible, false);
  await h.call("pop", "menu", "popup", { x: 40, y: 60 });
  let layout = (await h.inspect("pop"))?.layout;
  assert.deepEqual([layout?.visible, layout?.left, layout?.top], [true, 40, 60]);
  await h.dispatch("pop", "click", { data: { path: "0" } });
  assert.equal((await h.inspect("pop"))?.layout.visible, false);
  await h.call("pop", "menu", "popup", { x: 1, y: 1 });
  await h.dispatch("pop", "pointerdown");
  await h.dispatch("@root", "pointerdown");
  assert.equal((await h.inspect("pop"))?.layout.visible, true);
  await h.dispatch("@root", "pointerdown");
  layout = (await h.inspect("pop"))?.layout;
  assert.equal(layout?.visible, false);
  assert.deepEqual(h.handled("onClick").map((p) => p.name), ["copy"]);
});

test("menu: while typing in a text field only Ctrl / Alt shortcuts that are not text-editing keys run", async () => {
  const items = [{ caption: "Edit", items: [{ name: "undo", caption: "Undo", shortcut: "Ctrl+Z" }, { name: "delete", caption: "Delete", shortcut: "Delete" }, { name: "move", caption: "Move", shortcut: "W" }, { name: "open", caption: "Open", shortcut: "Ctrl+O" }] }];
  const h = controlHarness(UiMemory, [{ id: "m", components: [{ key: "menu", type: Menu, props: { items, onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  for (const editable of [true, false]) {
    await h.dispatch("@root", "keydown", { key: "z", ctrl: true, editable });
    await h.dispatch("@root", "keydown", { key: "Delete", editable });
    await h.dispatch("@root", "keydown", { key: "w", editable });
    await h.dispatch("@root", "keydown", { key: "o", ctrl: true, editable });
  }
  assert.deepEqual(h.handled("onClick").map((p) => p.name), ["open", "undo", "delete", "move", "open"]);
});
