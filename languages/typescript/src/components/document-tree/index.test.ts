// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { DocumentTree, type TreeNode } from "./index.js";

const D = { thing: "doc", component: "tree" };

function setup(root?: unknown) {
  const t = createTestProgram([{ id: "doc", components: [{ key: "tree", type: DocumentTree, props: { listeners: [PROBE], ...(root ? { root } : {}) } }] }]);
  const apply = async (ops: unknown[]) => {
    const name = `r${t.received.length}`;
    await t.request(D, "apply", { ops, reply: t.replyTo(name) });
    return t.payloads(name)[0] as { ids?: string[]; error?: string };
  };
  const latest = () => t.payloads("onChanged").at(-1) as { tree: TreeNode; canUndo: boolean; canRedo: boolean; selection?: unknown };
  const shape = (n: TreeNode): unknown => [n.id, n.children.map(shape)];
  return { t, apply, latest, shape };
}

test("starts from the root property and tells listeners", async () => {
  const { t, latest, shape } = setup({ id: "site", type: "site", props: { title: "Hi" }, children: [{ type: "section" }] });
  await t.program.whenIdle();
  assert.deepEqual(shape(latest().tree), ["site", [["n1", []]]]);
  assert.equal(latest().tree.props.title, "Hi");
  assert.equal(latest().canUndo, false);
});

test("insert, move, update, and remove nest and reorder nodes", async () => {
  const { apply, latest, shape } = setup();
  const { ids } = await apply([
    { op: "insert", parent: "root", node: { type: "section", children: [{ type: "column" }, { type: "column" }] } },
    { op: "insert", parent: "root", index: 0, node: { id: "top", type: "section" } },
  ]);
  assert.deepEqual(ids, ["n1", "top"]);
  assert.deepEqual(shape(latest().tree), ["root", [["top", []], ["n1", [["n2", []], ["n3", []]]]]]);
  await apply([{ op: "insert", parent: "n2", node: { type: "heading", props: { text: "A" } } }]);
  await apply([{ op: "move", id: "n4", parent: "n3" }, { op: "update", id: "n4", props: { level: 2 } }]);
  assert.deepEqual(latest().tree.children[1]?.children[1]?.children[0], { id: "n4", type: "heading", props: { text: "A", level: 2 }, children: [] });
  await apply([{ op: "remove", id: "n1" }]);
  assert.deepEqual(shape(latest().tree), ["root", [["top", []]]]);
});

test("a failing operation leaves the tree unchanged and answers with an error", async () => {
  const { apply, latest } = setup();
  await apply([{ op: "insert", parent: "root", node: { id: "a", type: "x" } }]);
  const before = latest();
  for (const ops of [
    [{ op: "insert", parent: "root", node: { type: "y" } }, { op: "remove", id: "missing" }],
    [{ op: "remove", id: "root" }],
    [{ op: "insert", parent: "root", node: { id: "a", type: "dup" } }],
    [{ op: "move", id: "a", parent: "a" }],
    [{ op: "explode" }],
  ]) {
    assert.match(String((await apply(ops)).error), /./);
  }
  assert.equal(latest(), before, "no change was announced");
});

test("each apply is one undo step; redo replays; a new change clears redo", async () => {
  const { t, apply, latest, shape } = setup();
  await apply([{ op: "insert", parent: "root", node: { id: "a", type: "x" } }, { op: "insert", parent: "root", node: { id: "b", type: "x" } }]);
  await apply([{ op: "update", id: "a", props: { v: 1 } }]);
  await t.request(D, "undo");
  assert.deepEqual(latest().tree.children[0]?.props, {});
  await t.request(D, "undo");
  assert.deepEqual(shape(latest().tree), ["root", []]);
  assert.equal(latest().canUndo, false);
  await t.request(D, "redo");
  assert.deepEqual(shape(latest().tree), ["root", [["a", []], ["b", []]]]);
  await apply([{ op: "remove", id: "b" }]);
  assert.equal(latest().canRedo, false);
});

test("get answers a subtree; load replaces the tree and clears history", async () => {
  const { t, apply, latest } = setup();
  await apply([{ op: "insert", parent: "root", node: { id: "s", type: "section", children: [{ id: "c", type: "column" }] } }]);
  await t.request(D, "get", { id: "s", reply: t.replyTo("sub") });
  assert.deepEqual(t.payloads("sub")[0], { node: { id: "s", type: "section", props: {}, children: [{ id: "c", type: "column", props: {}, children: [] }] } });
  await t.request(D, "load", { tree: { id: "other", type: "site" }, reply: t.replyTo("loaded") });
  assert.deepEqual(t.payloads("loaded"), [{ loaded: true }]);
  assert.equal(latest().tree.id, "other");
  assert.equal(latest().canUndo, false);
});

test("snapshots are copies: changing one does not change the tree", async () => {
  const { t, apply, latest } = setup();
  await apply([{ op: "insert", parent: "root", node: { id: "a", type: "x", props: { list: [1] } } }]);
  (latest().tree.children[0]?.props.list as number[]).push(2);
  await t.request(D, "get", { id: "a", reply: t.replyTo("a") });
  assert.deepEqual((t.payloads("a")[0]?.node as TreeNode).props.list, [1]);
});

test("a step keeps the selection from before and after it: undo answers before, redo after", async () => {
  const { t, latest } = setup();
  const step = (ops: unknown[], before: unknown, after: unknown) => t.request(D, "apply", { ops, selection: { before, after } });
  await step([{ op: "insert", parent: "root", node: { id: "a", type: "x" } }], { at: 0 }, { at: 1 });
  assert.deepEqual(latest().selection, { at: 1 });
  await step([{ op: "update", id: "a", props: { v: 1 } }], { at: 1 }, { at: 2 });
  await t.request(D, "undo");
  assert.deepEqual(latest().selection, { at: 1 }, "undo puts back the selection from before the step");
  await t.request(D, "undo");
  assert.deepEqual(latest().selection, { at: 0 });
  await t.request(D, "redo");
  assert.deepEqual(latest().selection, { at: 1 }, "redo puts back the selection from after it");
  await t.request(D, "apply", { ops: [{ op: "remove", id: "a" }] });
  assert.equal("selection" in latest(), false, "a step without a selection sends none");
});
