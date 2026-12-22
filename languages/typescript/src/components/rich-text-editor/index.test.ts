// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import type { Payload } from "../../framework/component.js";
import { createTestProgram } from "../../framework/testing.js";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import type { UiNode } from "../../interfaces/ui.js";
import { DocumentTree, type NewNode, type TreeNode, type TreeOp } from "../document-tree/index.js";
import { UiDom } from "../ui-dom/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { RichTextEditor } from "./index.js";
import { fromTree, plainText } from "./model.js";

const EDITOR = { thing: "e", component: "editor" };
const DOCUMENT = { thing: "e", component: "document" };
const para = (text: string, marks: Record<string, unknown> = {}): NewNode => ({ type: "block", props: { style: "paragraph" }, children: text ? [{ type: "run", props: { text, ...marks } }] : [] });
const docOf = (...blocks: NewNode[]): NewNode => ({ id: "root", type: "doc", children: blocks });

const things = (props: Record<string, unknown> = {}, root: NewNode = docOf(para(""))) => [
  {
    id: "e",
    components: [
      { key: "document", type: DocumentTree, props: { root, listeners: [{ component: "editor" }] } },
      { key: "editor", type: RichTextEditor, props },
    ],
  },
];

const harness = (props: Record<string, unknown> = {}, root?: NewNode) => {
  const h = controlHarness(UiMemory, things(props, root));
  let n = 0;
  const ask = async (to: typeof EDITOR, action: string, payload: Payload = {}) => {
    const name = `r${n++}`;
    await h.t.request(to, action, { ...payload, reply: h.t.replyTo(name) });
    return h.t.payloads(name)[0] ?? {};
  };
  const act = (action: string, payload: Payload = {}) => ask(EDITOR, action, payload);
  const tree = async () => (await ask(DOCUMENT, "get")).node as TreeNode;
  const text = async () => plainText(fromTree(await tree()));
  const apply = (ops: TreeOp[]) => ask(DOCUMENT, "apply", { ops });
  const shown = async () => ((await h.inspect("e"))?.nodes ?? []) as UiNode[];
  return { ...h, act, tree, text, apply, shown };
};

const walk = (nodes: UiNode[], visit: (node: UiNode) => void) => {
  for (const node of nodes) {
    visit(node);
    walk((node.children ?? []) as UiNode[], visit);
  }
};

test("rich-text-editor: types, deletes by code point, and splits blocks in the document-tree", async () => {
  const h = harness();
  await h.t.program.whenIdle();
  await h.act("insertText", { text: "한글" });
  assert.equal(await h.text(), "한글");
  await h.act("deleteText", { direction: "backward" });
  assert.equal(await h.text(), "한");
  await h.act("insertText", { text: "a😀b" });
  await h.act("setSelection", { anchor: { slot: 0, offset: "한a😀".length } });
  await h.act("deleteText", { direction: "backward" });
  assert.equal(await h.text(), "한ab");
  await h.act("setSelection", { anchor: { slot: 0, offset: 1 }, focus: { slot: 0, offset: 2 } });
  await h.act("deleteText");
  assert.equal(await h.text(), "한b");
  await h.act("insertText", { text: "\nnext" });
  assert.equal(await h.text(), "한\nnextb");
  const tree = await h.tree();
  assert.deepEqual(tree.children.map((block) => [block.type, block.props.style]), [["block", "paragraph"], ["block", "paragraph"]]);
  assert.deepEqual(tree.children[1]?.children.map((run) => run.props.text), ["nextb"]);
  assert.deepEqual(h.t.errors, []);
});

test("rich-text-editor: typing updates the run in place, so one keystroke is one small tree step", async () => {
  const h = harness({}, docOf(para("Hello")));
  await h.t.program.whenIdle();
  const before = await h.tree();
  await h.act("setSelection", { anchor: { slot: 0, offset: 5 } });
  await h.act("insertText", { text: "!" });
  const after = await h.tree();
  assert.equal(after.children[0]?.children[0]?.id, before.children[0]?.children[0]?.id, "the run node is kept");
  assert.equal(after.children[0]?.children[0]?.props.text, "Hello!");
});

test("rich-text-editor: merges blocks, formats runs, and toggles marks", async () => {
  const h = harness({}, docOf(para("Hello"), para("World")));
  await h.t.program.whenIdle();
  await h.act("setSelection", { anchor: { slot: 0, offset: 1 }, focus: { slot: 0, offset: 4 } });
  await h.act("applyFormat", { bold: true, italic: true, color: "#112233", fontFamily: "Times New Roman", fontSize: 18 });
  const runs = (await h.tree()).children[0]?.children.map((run) => ({ text: run.props.text, bold: run.props.bold, color: run.props.color, fontSize: run.props.fontSize }));
  assert.deepEqual(runs, [
    { text: "H", bold: undefined, color: undefined, fontSize: undefined },
    { text: "ell", bold: true, color: "#112233", fontSize: 18 },
    { text: "o", bold: undefined, color: undefined, fontSize: undefined },
  ]);
  const styles: string[] = [];
  walk(await h.shown(), (node) => {
    if (node.attrs?.style) styles.push(node.attrs.style);
  });
  assert.match(styles.join("\n"), /font-weight: 700/);
  assert.match(styles.join("\n"), /font-family: "Times New Roman"/);
  await h.act("toggleFormat", { mark: "bold" });
  assert.equal((await h.tree()).children[0]?.children[1]?.props.bold, undefined);
  await h.act("setSelection", { anchor: { slot: 0, offset: 3 }, focus: { slot: 1, offset: 2 } });
  await h.act("deleteText");
  assert.equal(await h.text(), "Helrld");
  await h.act("insertText", { text: "\n" });
  await h.act("deleteText", { direction: "backward" });
  assert.equal(await h.text(), "Helrld");
  const bad = await h.act("applyFormat", { color: "red; background: url(x)" });
  assert.equal(bad.error, undefined);
  assert.ok(!JSON.stringify(await h.tree()).includes("url("), "an unsafe color never reaches the tree");
});

test("rich-text-editor: block styles and tables come from document-tree operations on the nodes getSelection names", async () => {
  const h = harness({ placeholder: "Write" });
  await h.t.program.whenIdle();
  const placeholders: string[] = [];
  walk(await h.shown(), (node) => {
    if (node.attrs?.["data-placeholder"]) placeholders.push(node.attrs["data-placeholder"]);
  });
  assert.deepEqual(placeholders, ["Write"]);
  await h.act("insertText", { text: "Title" });
  const restyle = async (props: Record<string, unknown>) => {
    const { nodes } = (await h.act("getSelection")) as { nodes: string[] };
    await h.apply(nodes.map((id) => ({ op: "update", id, props })));
  };
  await restyle({ style: "heading", level: 2 });
  assert.equal((await h.shown())[0]?.tag, "h2");
  await restyle({ style: "bullet" });
  assert.equal((await h.shown())[0]?.tag, "ul");
  await h.act("insertText", { text: "\nSecond" });
  let shown = await h.shown();
  assert.equal(shown[0]?.tag, "ul");
  assert.equal((shown[0]?.children ?? []).length, 2, "Enter in a list item makes another item");
  await h.act("insertText", { text: "\n\n" });
  assert.equal((await h.tree()).children.at(-1)?.props.style, "paragraph", "Enter on an empty item ends the list");
  // A 2 x 2 table after the current block, then a row: plain document-tree inserts.
  const cell = (): NewNode => ({ type: "cell", children: [] });
  const { ids } = (await h.apply([{ op: "insert", parent: "root", node: { type: "table", children: [{ type: "row", children: [cell(), cell()] }, { type: "row", children: [cell(), cell()] }] } }])) as { ids: string[] };
  shown = await h.shown();
  assert.ok(shown.some((node) => node.tag === "table"));
  await h.act("setSelection", { anchor: { slot: 3, offset: 0 } });
  await h.act("insertText", { text: "A1" });
  const table = (await h.tree()).children.find((node) => node.id === ids[0]);
  assert.equal(table?.children[0]?.children[0]?.children[0]?.props.text, "A1");
  await h.act("insertText", { text: "\nx" });
  assert.equal((await h.tree()).children.find((node) => node.id === ids[0])?.children[0]?.children[0]?.children[0]?.props.text, "A1\nx", "Enter in a cell is a line break");
  const { nodes } = (await h.act("getSelection")) as { nodes: string[] };
  assert.equal(nodes.length, 1);
  assert.deepEqual(h.t.errors, []);
});

test("rich-text-editor: document-tree undo and redo restore the text and put the caret back", async () => {
  const h = harness();
  await h.t.program.whenIdle();
  await h.act("insertText", { text: "AB" });
  await h.act("setSelection", { anchor: { slot: 0, offset: 1 } });
  await h.act("insertText", { text: "x" });
  assert.equal(await h.text(), "AxB");
  await h.t.request(DOCUMENT, "undo", {});
  assert.equal(await h.text(), "AB");
  assert.deepEqual((await h.act("getSelection")).anchor, { slot: 0, offset: 1 }, "the caret goes back to where the edit started");
  await h.t.request(DOCUMENT, "redo", {});
  assert.equal(await h.text(), "AxB");
  assert.deepEqual((await h.act("getSelection")).anchor, { slot: 0, offset: 2 });
  await h.act("setReadOnly", { readOnly: true });
  assert.match(String((await h.act("insertText", { text: "C" })).error), /read-only/);
  assert.equal(await h.text(), "AxB");
});

test("rich-text-editor: ui events type, compose Korean once at the caret where it began, and undo", async () => {
  const h = harness();
  await h.t.program.whenIdle();
  await h.dispatch("e", "beforeinput", { inputType: "insertText", value: "Hi" });
  assert.equal(await h.text(), "Hi");
  const at = (offset: number) => ({ slot: "0", offset: String(offset), endSlot: "0", endOffset: String(offset) });
  await h.dispatch("e", "pointerup", { data: at(1) });
  await h.dispatch("e", "beforeinput", { inputType: "insertText", value: "X", data: at(1) });
  assert.equal(await h.text(), "HXi");
  await h.dispatch("e", "compositionstart", { data: at(3) });
  await h.dispatch("e", "beforeinput", { inputType: "insertCompositionText", value: "ㅎ", data: at(4) });
  await h.dispatch("e", "keyup", { key: "Process", data: at(4) });
  await h.dispatch("e", "compositionend", { value: "한", data: at(4) });
  await h.dispatch("e", "beforeinput", { inputType: "insertText", value: "한" });
  assert.equal(await h.text(), "HXi한");
  await h.dispatch("e", "compositionstart", { data: at(4) });
  await h.dispatch("e", "compositionend", { value: "글" });
  assert.equal(await h.text(), "HXi한글");
  await h.dispatch("e", "beforeinput", { inputType: "insertFromPaste", value: "!", data: at(6) });
  assert.equal(await h.text(), "HXi한글!");
  await h.dispatch("e", "beforeinput", { inputType: "historyUndo", data: at(7) });
  assert.equal(await h.text(), "HXi한글");
  await h.dispatch("e", "beforeinput", { inputType: "deleteContentBackward", data: at(6) });
  assert.equal(await h.text(), "HXi한");
  assert.deepEqual(h.t.errors, []);
});

test("rich-text-editor: in ui-dom a composition commits once and a plain beforeinput after it does not double it", async () => {
  const document = new Window({ width: 1024, height: 768 }).document as unknown as Document;
  const t = createTestProgram([{ id: "ui", components: [{ key: "ui", type: UiDom, props: { document, theme: "none" } }] }, ...things()]);
  await t.program.whenIdle();
  const el = document.querySelector('[data-ui-id="e"]') as HTMLElement;
  assert.equal(el.getAttribute("contenteditable"), "true");
  assert.equal(el.className, "pc-rich-text");
  const view = document.defaultView as unknown as { CompositionEvent: typeof CompositionEvent; InputEvent: typeof InputEvent };
  // happy-dom drops data from the init dictionary, so it is set on the event as a browser would.
  const withData = <E extends Event>(e: E, data: string): E => Object.defineProperty(e, "data", { value: data });
  const compose = (type: string, data: string) => el.dispatchEvent(withData(new view.CompositionEvent(type, { bubbles: true }), data));
  const input = (inputType: string, data: string) => {
    const e = withData(new view.InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType }), data);
    el.dispatchEvent(e);
    return e;
  };
  compose("compositionstart", "");
  compose("compositionupdate", "ㅎ");
  assert.equal(input("insertCompositionText", "ㅎ").defaultPrevented, false, "the browser keeps the composing syllable");
  compose("compositionend", "한");
  await t.program.whenIdle();
  assert.equal(input("insertText", "한").defaultPrevented, true, "a repeat of the committed text is swallowed");
  await t.program.whenIdle();
  const text = async () => {
    const name = `doc${t.received.length}`;
    await t.request(DOCUMENT, "get", { reply: t.replyTo(name) });
    return plainText(fromTree(t.payloads(name)[0]?.node as TreeNode));
  };
  assert.equal(await text(), "한");
  assert.equal(input("insertText", "!").defaultPrevented, true, "the editor draws typed text itself");
  await t.program.whenIdle();
  assert.equal(await text(), "한!");
  assert.equal(el.textContent, "한!");
  assert.deepEqual(t.errors, []);
});

test("rich-text-editor: pictures are one character, layout props stay through edits, and Word cells draw merged", async () => {
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const root: NewNode = {
    id: "root",
    type: "doc",
    props: { media: { "word/media/a.png": { contentType: "image/png", data: PNG } } },
    children: [
      { type: "block", props: { style: "paragraph", align: "center", indentLeft: 720 }, children: [{ type: "run", props: { text: "ab" } }, { type: "image", props: { media: "word/media/a.png", width: 952500, height: 476250, alt: "dot" } }, { type: "run", props: { text: "cd" } }] },
      { type: "table", children: [{ type: "row", children: [{ type: "cell", props: { colSpan: 2, shading: "FFF2CC" }, children: [] }] }] },
    ],
  };
  const h = harness({}, root);
  await h.t.program.whenIdle();
  const img = (nodes: UiNode[]) => {
    const found: UiNode[] = [];
    walk(nodes, (node) => {
      if (node.tag === "img") found.push(node);
    });
    return found;
  };
  let pictures = img(await h.shown());
  assert.equal(pictures.length, 1);
  assert.equal(pictures[0]?.attrs?.src, `data:image/png;base64,${PNG}`);
  assert.deepEqual([pictures[0]?.attrs?.width, pictures[0]?.attrs?.height, pictures[0]?.attrs?.["data-char"]], ["100", "50", "\uFFFC"]);
  const p = (await h.shown())[0];
  assert.match(String(p?.attrs?.style), /text-align: center; margin-left: 48px/);
  const td = (await h.shown())[1]?.children?.[0]?.children?.[0]?.children?.[0] as UiNode;
  assert.deepEqual([td.tag, td.attrs?.colspan, td.attrs?.style], ["td", "2", "background-color: #FFF2CC"]);
  // Type after the picture (offset 3 is just past it), then split the paragraph before the picture.
  await h.act("setSelection", { anchor: { slot: 0, offset: 3 } });
  await h.act("insertText", { text: "X" });
  assert.equal(await h.text(), "ab\uFFFCXcd\n");
  await h.act("setSelection", { anchor: { slot: 0, offset: 1 } });
  await h.act("insertText", { text: "\n" });
  const tree = await h.tree();
  assert.deepEqual(tree.children.slice(0, 2).map((b) => [b.props.align, b.props.indentLeft, b.children.map((c) => c.type)]), [
    ["center", 720, ["run"]],
    ["center", 720, ["run", "image", "run"]],
  ]);
  pictures = img(await h.shown());
  assert.equal(pictures.length, 1, "the picture survives the edits");
  await h.act("setSelection", { anchor: { slot: 1, offset: 2 } });
  await h.act("deleteText", { direction: "backward" });
  assert.equal(img(await h.shown()).length, 0, "Backspace removes the picture like a character");
  assert.deepEqual(h.t.errors, []);
});
