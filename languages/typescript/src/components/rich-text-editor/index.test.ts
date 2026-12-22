// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import type { Payload } from "../../framework/component.js";
import { createTestProgram } from "../../framework/testing.js";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import type { UiNode } from "../../interfaces/ui.js";
import { UiDom } from "../ui-dom/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { RichTextEditor } from "./index.js";
import type { RichDocument, RichRun } from "./model.js";

const harness = (props: Record<string, unknown> = {}) => {
  const h = controlHarness(UiMemory, [{ id: "e", components: [{ key: "editor", type: RichTextEditor, props: { onChange: PROBE_HANDLER, ...props } }] }]);
  let n = 0;
  const act = async (action: string, payload: Payload = {}) => {
    const name = `r${n++}`;
    await h.t.request({ thing: "e", component: "editor" }, action, { ...payload, reply: h.t.replyTo(name) });
    return h.t.payloads(name)[0] ?? {};
  };
  return { ...h, act };
};

const textOf = (doc: RichDocument) => doc.blocks;

const runs = (payload: Payload) => ((payload.document as RichDocument).blocks[0] as { runs: RichRun[] }).runs;

const walk = (nodes: UiNode[], visit: (node: UiNode) => void) => {
  for (const node of nodes) {
    visit(node);
    walk((node.children ?? []) as UiNode[], visit);
  }
};

test("rich-text-editor: types, deletes by code point, and splits paragraphs", async () => {
  const h = harness();
  assert.equal((await h.act("insertText", { text: "한글" })).text, "한글");
  assert.equal((await h.act("deleteText", { direction: "backward" })).text, "한");
  assert.equal((await h.act("insertText", { text: "a😀b" })).text, "한a😀b");
  const beforeEmoji = "한a😀".length;
  await h.act("setSelection", { anchor: { slot: 0, offset: beforeEmoji } });
  assert.equal((await h.act("deleteText", { direction: "backward" })).text, "한ab");
  await h.act("setSelection", { anchor: { slot: 0, offset: 1 }, focus: { slot: 0, offset: 2 } });
  assert.equal((await h.act("deleteText")).text, "한b");
  assert.equal((await h.act("insertText", { text: "\nnext" })).text, "한\nnextb");
  assert.deepEqual(textOf((await h.act("getDocument")).document as RichDocument).map((block) => block.type), ["paragraph", "paragraph"]);
  assert.deepEqual(h.t.errors, []);
});

test("rich-text-editor: merges paragraphs, formats runs, and toggles marks", async () => {
  const h = harness();
  await h.act("setDocument", {
    document: { blocks: [{ type: "paragraph", runs: [{ text: "Hello" }] }, { type: "paragraph", runs: [{ text: "World" }] }] },
  });
  await h.act("setSelection", { anchor: { slot: 0, offset: 1 }, focus: { slot: 0, offset: 4 } });
  await h.act("applyFormat", { bold: true, italic: true, color: "#112233", fontFamily: "Times New Roman", fontSize: 18 });
  assert.deepEqual(runs(await h.act("getDocument")).map((run) => ({ text: run.text, bold: run.bold, color: run.color, fontSize: run.fontSize })), [
    { text: "H", bold: undefined, color: undefined, fontSize: undefined },
    { text: "ell", bold: true, color: "#112233", fontSize: 18 },
    { text: "o", bold: undefined, color: undefined, fontSize: undefined },
  ]);
  const shown = await h.inspect("e");
  const styles: string[] = [];
  walk((shown?.nodes ?? []) as UiNode[], (node) => {
    if (node.attrs?.style) styles.push(node.attrs.style);
  });
  assert.match(styles.join("\n"), /font-weight: 700/);
  assert.match(styles.join("\n"), /font-family: "Times New Roman"/);
  assert.match(styles.join("\n"), /color: #112233/);
  await h.act("toggleFormat", { mark: "bold" });
  assert.equal(runs(await h.act("getDocument"))[1]?.bold, undefined);
  await h.act("setSelection", { anchor: { slot: 0, offset: 3 }, focus: { slot: 1, offset: 2 } });
  assert.equal((await h.act("deleteText")).text, "Helrld");
  await h.act("setDocument", { document: { blocks: [{ type: "paragraph", runs: [{ text: "Hello" }] }, { type: "paragraph", runs: [{ text: "World" }] }] } });
  await h.act("setSelection", { anchor: { slot: 1, offset: 0 } });
  assert.equal((await h.act("deleteText", { direction: "backward" })).text, "HelloWorld");
});

test("rich-text-editor: headings, lists, and tables", async () => {
  const h = harness({ placeholder: "Write" });
  await h.t.program.whenIdle();
  const empty = await h.inspect("e");
  const placeholders: string[] = [];
  walk((empty?.nodes ?? []) as UiNode[], (node) => {
    if (node.attrs?.["data-placeholder"]) placeholders.push(node.attrs["data-placeholder"]);
  });
  assert.deepEqual(placeholders, ["Write"]);
  await h.act("insertText", { text: "Title" });
  await h.act("setBlock", { type: "heading", level: 2 });
  let nodes = ((await h.inspect("e"))?.nodes ?? []) as UiNode[];
  assert.equal(nodes[0]?.tag, "h2");
  await h.act("setBlock", { type: "list", ordered: false });
  nodes = ((await h.inspect("e"))?.nodes ?? []) as UiNode[];
  assert.equal(nodes[0]?.tag, "ul");
  await h.act("insertText", { text: "\nSecond" });
  await h.act("setBlock", { type: "list", ordered: true });
  nodes = ((await h.inspect("e"))?.nodes ?? []) as UiNode[];
  assert.equal(nodes[0]?.tag, "ol");
  assert.equal((nodes[0]?.children ?? []).length, 2);
  await h.act("setBlock", { type: "paragraph" });
  await h.act("insertTable", { rows: 2, columns: 2 });
  const table = (await h.act("getDocument")).document as RichDocument;
  const tableBlock = table.blocks.find((block) => block.type === "table");
  assert.equal(tableBlock?.type, "table");
  if (tableBlock?.type === "table") assert.deepEqual([tableBlock.rows.length, tableBlock.rows[0]?.cells.length], [2, 2]);
  await h.act("insertText", { text: "A1" });
  await h.act("editTable", { op: "insertRow" });
  await h.act("editTable", { op: "insertColumn" });
  const grown = (await h.act("getDocument")).document as RichDocument;
  const grownTable = grown.blocks.find((block) => block.type === "table");
  if (grownTable?.type !== "table") assert.fail("table missing");
  assert.deepEqual([grownTable.rows.length, grownTable.rows[0]?.cells.length], [3, 3]);
  assert.equal(grownTable.rows[0]?.cells[0]?.runs.map((run) => run.text).join(""), "A1");
  await h.act("editTable", { op: "deleteRow", index: 2 });
  await h.act("editTable", { op: "deleteColumn", index: 2 });
  const shrunk = (await h.act("getDocument")).document as RichDocument;
  const shrunkTable = shrunk.blocks.find((block) => block.type === "table");
  if (shrunkTable?.type !== "table") assert.fail("table missing");
  assert.deepEqual([shrunkTable.rows.length, shrunkTable.rows[0]?.cells.length], [2, 2]);
  const refused = await h.act("setBlock", { type: "heading" });
  assert.match(String(refused.error), /table/);
  nodes = ((await h.inspect("e"))?.nodes ?? []) as UiNode[];
  assert.ok(nodes.some((node) => node.tag === "table"));
});

test("rich-text-editor: keeps images, merges, headers, and page setup on the document", async () => {
  const h = harness();
  const document: RichDocument = {
    blocks: [
      { type: "paragraph", align: "center", runs: [{ text: "가" }, { text: "\uFFFC", image: { media: "word/media/a.png", width: 914400, height: 914400, alt: "점" } }] },
      { type: "table", rows: [{ cells: [{ runs: [{ text: "병합" }], colSpan: 2, shading: "#ffff00" }] }] },
    ],
    headers: [{ kind: "default", blocks: [{ type: "paragraph", runs: [{ text: "머리글" }] }] }],
    page: { width: 12240, height: 15840, orient: "portrait", marginTop: 720 },
    media: { "word/media/a.png": { contentType: "image/png", data: "aGk=" } },
    preservedParts: { "word/comments.xml": { contentType: "application/xml", data: "<c/>", encoding: "utf8" } },
  };
  const loaded = await h.act("setDocument", { document });
  assert.equal(loaded.error, undefined);
  const back = loaded.document as RichDocument;
  const first = back.blocks[0];
  assert.equal(first?.type, "paragraph");
  if (first?.type === "paragraph") {
    assert.equal(first.align, "center");
    assert.equal(first.runs[1]?.image?.alt, "점");
  }
  const table = back.blocks[1];
  assert.equal(table?.type, "table");
  if (table?.type === "table") {
    assert.equal(table.rows[0]?.cells[0]?.colSpan, 2);
    assert.equal(table.rows[0]?.cells[0]?.shading, "#ffff00");
  }
  assert.equal(back.headers?.[0]?.kind, "default");
  assert.equal(back.page?.orient, "portrait");
  assert.equal(back.preservedParts?.["word/comments.xml"]?.data, "<c/>");
  const shown = await h.inspect("e");
  const tags: string[] = [];
  walk((shown?.nodes ?? []) as UiNode[], (node) => tags.push(node.tag));
  assert.ok(tags.includes("img"));
  assert.match(String((await h.act("getDocument")).text), /가/);
});

test("rich-text-editor: undo and redo restore the document, and a bad snapshot is refused", async () => {
  const h = harness();
  await h.act("insertText", { text: "A" });
  await h.act("insertText", { text: "B" });
  assert.equal((await h.act("undo")).text, "A");
  assert.equal((await h.act("undo")).text, "");
  assert.match(String((await h.act("undo")).error), /undo/);
  assert.equal((await h.act("redo")).text, "A");
  assert.equal((await h.act("redo")).text, "AB");
  const bad = await h.act("setDocument", { document: { blocks: [] } });
  assert.match(String(bad.error), /snapshot/);
  assert.equal((await h.act("getDocument")).text, "AB");
  await h.act("setReadOnly", { readOnly: true });
  assert.match(String((await h.act("insertText", { text: "C" })).error), /read-only/);
  assert.equal((await h.act("getDocument")).text, "AB");
});

test("rich-text-editor: ui events insert, compose Korean once, and move the caret", async () => {
  const h = harness();
  await h.t.program.whenIdle();
  await h.dispatch("e", "beforeinput", { inputType: "insertText", value: "Hi" });
  assert.equal((await h.act("getDocument")).text, "Hi");
  await h.dispatch("e", "pointerup", { data: { slot: "0", offset: "1", endSlot: "0", endOffset: "1" } });
  await h.dispatch("e", "beforeinput", { inputType: "insertText", value: "X", data: { slot: "0", offset: "1", endSlot: "0", endOffset: "1" } });
  assert.equal((await h.act("getDocument")).text, "HXi");
  await h.dispatch("e", "compositionstart", { data: { slot: "0", offset: "3", endSlot: "0", endOffset: "3" } });
  await h.dispatch("e", "compositionupdate", { value: "ㅎ" });
  await h.dispatch("e", "compositionend", { value: "한" });
  await h.dispatch("e", "beforeinput", { inputType: "insertText", value: "한" });
  assert.equal((await h.act("getDocument")).text, "HXi한");
  assert.equal(h.handled("onChange").length > 0, true);
  const last = h.handled("onChange").at(-1) as { text?: string };
  assert.equal(last?.text, "HXi한");
  assert.deepEqual(h.t.errors, []);
});

test("rich-text-editor: ui-dom commits a composition once and prevents a plain beforeinput from doubling it", async () => {
  const document = new Window({ width: 1024, height: 768 }).document as unknown as Document;
  const t = createTestProgram([
    { id: "ui", components: [{ key: "ui", type: UiDom, props: { document, theme: "none" } }] },
    { id: "e", components: [{ key: "editor", type: RichTextEditor }] },
  ]);
  await t.program.whenIdle();
  const el = document.querySelector('[data-ui-id="e"]') as HTMLElement;
  assert.equal(el.getAttribute("contenteditable"), "true");
  assert.equal(el.className, "pc-rich-text");
  const view = document.defaultView as unknown as { CompositionEvent: typeof CompositionEvent; InputEvent: typeof InputEvent };
  el.dispatchEvent(new view.CompositionEvent("compositionstart", { bubbles: true, data: "" }));
  el.dispatchEvent(new view.CompositionEvent("compositionupdate", { bubbles: true, data: "ㅎ" }));
  el.dispatchEvent(new view.CompositionEvent("compositionend", { bubbles: true, data: "한" }));
  await t.program.whenIdle();
  el.dispatchEvent(new view.InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: "한" }));
  await t.program.whenIdle();
  await t.request({ thing: "e", component: "editor" }, "getDocument", { reply: t.replyTo("doc") });
  assert.equal(t.payloads("doc")[0]?.text, "한");
  el.dispatchEvent(new view.InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: "!" }));
  await t.program.whenIdle();
  await t.request({ thing: "e", component: "editor" }, "getDocument", { reply: t.replyTo("more") });
  assert.equal(t.payloads("more")[0]?.text, "한!");
  assert.equal(el.textContent, "한!");
  assert.deepEqual(t.errors, []);
});
