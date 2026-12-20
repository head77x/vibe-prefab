// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { TreeView } from "./index.js";

const items = [{ text: "Components", children: [{ text: "Standard", children: [{ text: "TButton" }] }, { text: "Additional" }] }, { text: "Things" }];
const texts = (nodes: unknown[]): string[] =>
  (nodes as { tag: string; text?: string; attrs?: Record<string, string>; children?: unknown[] }[]).flatMap((n) => [...(n.attrs?.["aria-selected"] !== undefined ? [n.children?.map((c) => (c as { text: string }).text).join("") ?? ""] : []), ...texts(n.children ?? [])]);

test("tree-view: opens nodes with the arrow, selects with the text", async () => {
  const h = controlHarness(UiMemory, [{ id: "t", components: [{ key: "tree", type: TreeView, props: { items, onChange: PROBE_HANDLER, onExpand: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.deepEqual(texts((await h.inspect("t"))?.nodes ?? []), ["Components", "Things"]);
  await h.dispatch("t", "click", { data: { path: "0", toggle: "" } });
  assert.deepEqual(texts((await h.inspect("t"))?.nodes ?? []), ["Components", "Standard", "Additional", "Things"]);
  await h.dispatch("t", "click", { data: { path: "0/1" } });
  assert.deepEqual(h.handled("onExpand"), [{ sender: "t", path: "0", text: "Components", expanded: true }]);
  assert.deepEqual(h.handled("onChange"), [{ sender: "t", path: "0/1", text: "Additional", selection: ["0/1"] }]);
});

test("tree-view: full expand, add, remove, and getSelected", async () => {
  const h = controlHarness(UiMemory, [{ id: "t", components: [{ key: "tree", type: TreeView, props: { items } }] }]);
  await h.t.program.whenIdle();
  await h.call("t", "tree", "fullExpand");
  assert.equal(texts((await h.inspect("t"))?.nodes ?? []).length, 5);
  await h.call("t", "tree", "add", { parent: "1", item: { text: "Program" } });
  await h.call("t", "tree", "remove", { path: "0/0" });
  await h.call("t", "tree", "expand", { path: "1" });
  await h.call("t", "tree", "select", { path: "1/0" });
  assert.deepEqual(texts((await h.inspect("t"))?.nodes ?? []), ["Components", "Additional", "Things", "Program"]);
  await h.call("t", "tree", "getSelected", { reply: h.t.replyTo("sel") });
  assert.deepEqual(h.handled("sel")[0], { path: "1/0", text: "Program", selection: ["1/0"] });
});

test("tree-view: multiSelect adds with Ctrl-click and ranges with Shift-click", async () => {
  const h = controlHarness(UiMemory, [{ id: "t", components: [{ key: "tree", type: TreeView, props: { items: [{ text: "a" }, { text: "b" }, { text: "c" }, { text: "d" }], multiSelect: true, onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  await h.dispatch("t", "click", { data: { path: "0" } });
  await h.dispatch("t", "click", { data: { path: "2" }, ctrl: true });
  await h.dispatch("t", "click", { data: { path: "3" }, shift: true });
  assert.deepEqual(h.handled("onChange").map((p) => p.selection), [["0"], ["0", "2"], ["2", "3"]]);
  await h.call("t", "tree", "setSelection", { paths: ["1", "3"] });
  assert.deepEqual(texts((await h.inspect("t"))?.nodes ?? []).length, 4);
  const selected = JSON.stringify((await h.inspect("t"))?.nodes).match(/"aria-selected":"true"/g)?.length;
  assert.equal(selected, 2);
});

test("tree-view: dragDrop reports drops inside a node, before it, and at the end", async () => {
  const h = controlHarness(UiMemory, [{ id: "t", components: [{ key: "tree", type: TreeView, props: { items: [{ text: "a" }, { text: "b", expanded: true, children: [{ text: "b1" }] }], dragDrop: true, onDrop: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const drag = async (path: string, drop: Record<string, string>) => {
    await h.dispatch("t", "dragstart", { data: { path } });
    await h.dispatch("t", "drop", { data: drop });
  };
  await drag("0", { path: "1" });
  await drag("1/0", { path: "0", gap: "" });
  await drag("0", { end: "" });
  await drag("1", { path: "1/0" });
  assert.deepEqual(h.handled("onDrop"), [
    { sender: "t", path: "0", paths: ["0"], target: "1", position: "inside" },
    { sender: "t", path: "1/0", paths: ["1/0"], target: "0", position: "before" },
    { sender: "t", path: "0", paths: ["0"], target: "", position: "end" },
  ]);
});
