// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { ListBox } from "./index.js";

const setup = (props: Record<string, unknown> = {}) =>
  controlHarness(UiMemory, [{ id: "l", components: [{ key: "list", type: ListBox, props: { items: ["Pascal", "C++", "TypeScript"], onClick: PROBE_HANDLER, onDblClick: PROBE_HANDLER, onClickCheck: PROBE_HANDLER, ...props } }] }]);
const picked = (nodes: { attrs?: Record<string, string> }[] = []) => nodes.map((n, i) => (n.attrs?.["aria-selected"] === "true" ? i : -1)).filter((i) => i >= 0);

test("list-box: click picks, double-click reports, arrows move", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.dispatch("l", "click", { data: { index: "1" } });
  await h.dispatch("l", "dblclick", { data: { index: "1" } });
  await h.dispatch("l", "keydown", { key: "ArrowDown" });
  assert.deepEqual(h.handled("onClick"), [
    { sender: "l", itemIndex: 1, item: "C++", selected: [1] },
    { sender: "l", itemIndex: 2, item: "TypeScript", selected: [2] },
  ]);
  assert.deepEqual(h.handled("onDblClick"), [{ sender: "l", itemIndex: 1, item: "C++" }]);
  assert.deepEqual(picked((await h.inspect("l"))?.nodes), [2]);
});

test("list-box: multiSelect with Ctrl and Shift", async () => {
  const h = setup({ multiSelect: true, items: ["a", "b", "c", "d"] });
  await h.t.program.whenIdle();
  await h.dispatch("l", "click", { data: { index: "0" } });
  await h.dispatch("l", "click", { data: { index: "2" }, shift: true });
  assert.deepEqual(picked((await h.inspect("l"))?.nodes), [0, 1, 2]);
  await h.dispatch("l", "click", { data: { index: "1" }, ctrl: true });
  await h.call("l", "list", "getSelected", { reply: h.t.replyTo("sel") });
  assert.deepEqual(h.handled("sel")[0], { itemIndex: 1, item: "b", selected: [0, 2], checked: [] });
});

test("list-box: add, remove, and check boxes (TCheckListBox)", async () => {
  const h = setup({ checkboxes: true });
  await h.t.program.whenIdle();
  await h.call("l", "list", "add", { item: "Delphi", index: 0 });
  await h.call("l", "list", "remove", { index: 2 });
  assert.deepEqual((await h.inspect("l"))?.nodes.map((n) => (n.children as { text?: string }[]).at(-1)?.text), ["Delphi", "Pascal", "TypeScript"]);
  await h.dispatch("l", "click", { data: { index: "0", check: "" } });
  assert.deepEqual(h.handled("onClickCheck"), [{ sender: "l", index: 0, item: "Delphi", checked: true }]);
  await h.call("l", "list", "getSelected", { reply: h.t.replyTo("sel") });
  assert.deepEqual(h.handled("sel")[0]?.checked, [0]);
});

test("list-box: setItems can change the icons; dragItems makes items draggable and reports drags", async () => {
  const h = controlHarness(UiMemory, [{ id: "l", components: [{ key: "list", type: ListBox, props: { dragItems: true, onDragStart: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  await h.call("l", "list", "setItems", { items: ["a", "b"], icons: ["🖼", "🔊"] });
  const json = JSON.stringify((await h.inspect("l"))?.nodes);
  assert.match(json, /"draggable":"true"/);
  assert.match(json, /🔊/);
  await h.dispatch("l", "dragstart", { data: { index: "1" } });
  assert.deepEqual(h.handled("onDragStart"), [{ sender: "l", itemIndex: 1, item: "b" }]);
});

test("list-box: setItems sets the check boxes' states with the items", async () => {
  const h = setup({ checkboxes: true, checked: [true, true, true] });
  await h.t.program.whenIdle();
  h.t.program.send({ thing: "l", component: "list" }, "setItems", { items: ["a", "b"], checked: [false, true] });
  await h.t.program.whenIdle();
  type Node = { tag: string; attrs?: Record<string, string>; children?: Node[] };
  const checks = async () => (((await h.inspect("l"))?.nodes ?? []) as Node[]).map((li) => li.children?.find((c) => c.tag === "input")?.attrs?.checked !== undefined);
  assert.deepEqual(await checks(), [false, true]);
  // Without checked, the states stay for the items that remain.
  h.t.program.send({ thing: "l", component: "list" }, "setItems", { items: ["x"] });
  await h.t.program.whenIdle();
  assert.deepEqual(await checks(), [false]);
});
