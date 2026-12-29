// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { runUiConformance } from "../../interfaces/ui.testkit.js";
import { UiDom } from "./index.js";

const page = () => new Window({ width: 1024, height: 768 }).document as unknown as Document;

runUiConformance("ui-dom", UiDom, () => ({ document: page() }));

test("ui-dom: draws real elements with data-ui-id, attributes, and positions", async () => {
  const document = page();
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiDom, props: { document } }] }]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "mount", { id: "ok", tag: "button", attrs: { type: "button" } });
  t.program.send(UI, "text", { id: "ok", text: "OK" });
  t.program.send(UI, "layout", { id: "ok", left: 8, top: 16, width: 75, height: 25 });
  t.program.send(UI, "attrs", { id: "ok", attrs: { disabled: "" } });
  await t.program.whenIdle();
  await t.request(UI, "get", { id: "ok", reply: t.replyTo("g") });
  const button = document.querySelector('[data-ui-id="ok"]') as HTMLButtonElement;
  assert.equal(button.tagName, "BUTTON");
  assert.equal(button.textContent, "OK");
  assert.equal(button.disabled, true);
  assert.deepEqual([button.style.position, button.style.left, button.style.top, button.style.width], ["absolute", "8px", "16px", "75px"]);
});

test("ui-dom: flow and grid containers use CSS layout", async () => {
  const document = page();
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiDom, props: { document } }] }]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "container", { id: "g", container: { mode: "grid", columns: 3, gap: 8 } });
  t.program.send(UI, "setParent", { id: "cell", parent: "g" });
  t.program.send(UI, "layout", { id: "cell", width: 50, height: 20 });
  await t.request(UI, "get", { id: "cell", reply: t.replyTo("g") });
  const grid = document.querySelector('[data-ui-id="g"]') as HTMLElement;
  assert.equal(grid.style.display, "grid");
  assert.match(grid.style.gridTemplateColumns, /repeat\(3/);
  assert.equal((document.querySelector('[data-ui-id="cell"]') as HTMLElement).style.position, "relative");
});

test("ui-dom: rootSelector draws inside that element and scopes page pointer events to it", async () => {
  const document = page();
  document.body.innerHTML = '<div id="outside"></div><div id="stage"></div>';
  const t = createTestProgram([
    { id: "s", components: [{ key: "ui", type: UiDom, props: { document, rootSelector: "#stage" } }] },
  ]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "mount", { id: "a", tag: "div" });
  t.program.send(UI, "listen", { id: "@root", event: "pointerdown", to: PROBE, action: "onDown" });
  await t.program.whenIdle();
  const stage = document.querySelector("#stage") as HTMLElement;
  assert.equal(document.querySelector('[data-ui-id="a"]')?.parentElement, stage);
  const fire = (el: Element) => el.dispatchEvent(new (document.defaultView as unknown as { PointerEvent: typeof PointerEvent }).PointerEvent("pointerdown", { bubbles: true }));
  fire(document.querySelector("#outside") as Element);
  fire(document.querySelector('[data-ui-id="a"]') as Element);
  await t.program.whenIdle();
  assert.equal(t.payloads("onDown").length, 1);
  t.program.end();
  assert.equal(stage.children.length, 0);
});

test("ui-dom: adds the theme once, and colorScheme fixes light or dark for the page", async () => {
  const document = page();
  const t = createTestProgram([
    { id: "a", components: [{ key: "ui", type: UiDom, props: { document, colorScheme: "dark" } }] },
    { id: "b", components: [{ key: "ui", type: UiDom, props: { document } }] },
  ]);
  await t.program.whenIdle();
  t.program.tick(0.016);
  assert.equal(document.querySelectorAll("#pc-theme").length, 1);
  assert.match(document.getElementById("pc-theme")?.textContent ?? "", /:root\[data-pc-scheme="dark"\]/);
  assert.match(document.getElementById("pc-theme")?.textContent ?? "", /@layer vp-base/);
  assert.match(document.getElementById("pc-theme")?.textContent ?? "", /--vp-accent:/);
  assert.equal(document.documentElement.getAttribute("data-pc-scheme"), "dark", "an auto ui leaves it as it is");
  t.program.end();
});

test("ui-dom: a control's own padding stays when it is laid out (only a container's layout sets padding)", async () => {
  const document = page();
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiDom, props: { document } }] }]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "mount", { id: "title", tag: "div" });
  t.program.send(UI, "style", { id: "title", style: { padding: "0 10px" } });
  t.program.send(UI, "layout", { id: "title", left: 0, top: 0, width: 100, height: 30 });
  t.program.send(UI, "mount", { id: "box", tag: "div" });
  t.program.send(UI, "container", { id: "box", container: { mode: "flow", padding: { left: 4 } } });
  t.program.send(UI, "mount", { id: "in", tag: "div", parent: "box" });
  await t.program.whenIdle();
  await new Promise((r) => setTimeout(r, 20));
  t.program.tick(0.016);
  await t.program.whenIdle();
  await new Promise((r) => setTimeout(r, 20));
  const el = (id: string) => document.querySelector(`[data-ui-id="${id}"]`) as HTMLElement;
  assert.equal(el("title").style.padding, "0px 10px");
  assert.equal(el("box").style.padding, "0px 0px 0px 4px");
  t.program.end();
});

test("ui-dom: content() updates elements in place, so a redraw keeps the nodes, focus, and typed text", async () => {
  const document = page();
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiDom, props: { document } }] }]);
  const UI = { thing: "s", component: "ui" };
  const rows = (picked: number, items: string[]) =>
    items.map((text, i) => ({ tag: "li", attrs: { "data-index": String(i), "aria-selected": String(i === picked) }, children: [{ tag: "input", attrs: { type: "checkbox", ...(i === 0 ? { checked: "" } : {}) } }, { tag: "span", text }] }));
  t.program.send(UI, "mount", { id: "list", tag: "ul" });
  t.program.send(UI, "content", { id: "list", nodes: rows(-1, ["a", "b"]) });
  await t.program.whenIdle();
  const ul = document.querySelector('[data-ui-id="list"]') as HTMLElement;
  const [first, second] = [...ul.querySelectorAll("li")];
  t.program.send(UI, "content", { id: "list", nodes: rows(1, ["a", "b2", "c"]) });
  await t.program.whenIdle();
  const after = [...ul.querySelectorAll("li")];
  assert.equal(after[0], first);
  assert.equal(after[1], second);
  assert.deepEqual(after.map((li) => [li.getAttribute("aria-selected"), li.textContent]), [["false", "a"], ["true", "b2"], ["false", "c"]]);
  assert.deepEqual(after.map((li) => (li.querySelector("input") as HTMLInputElement).checked), [true, false, false]);
  // A different tag is built anew; fewer nodes remove the rest.
  t.program.send(UI, "content", { id: "list", nodes: [{ tag: "p", text: "empty" }] });
  await t.program.whenIdle();
  assert.equal(ul.innerHTML, "<p>empty</p>");
  // Typed text in a field whose spec has no value stays.
  t.program.send(UI, "mount", { id: "box", tag: "div" });
  t.program.send(UI, "content", { id: "box", nodes: [{ tag: "input", attrs: { type: "text" } }] });
  await t.program.whenIdle();
  const input = document.querySelector('[data-ui-id="box"] input') as HTMLInputElement;
  input.value = "typed";
  t.program.send(UI, "content", { id: "box", nodes: [{ tag: "input", attrs: { type: "text", placeholder: "x" } }] });
  await t.program.whenIdle();
  assert.equal(document.querySelector('[data-ui-id="box"] input'), input);
  assert.equal(input.value, "typed");
});

test("ui-dom: with a selector, an event carries the data-* of the clicked element inside the matched one", async () => {
  const document = page();
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiDom, props: { document } }] }]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "mount", { id: "list", tag: "ul" });
  t.program.send(UI, "content", { id: "list", nodes: [{ tag: "li", attrs: { "data-index": "2" }, children: [{ tag: "input", attrs: { type: "checkbox", "data-check": "", "data-index": "9" } }, { tag: "span", text: "row" }] }] });
  t.program.send(UI, "listen", { id: "list", event: "click", to: PROBE, action: "onClick", selector: "li" });
  await t.program.whenIdle();
  const click = (el: Element) => (el as HTMLElement).click();
  click(document.querySelector('[data-ui-id="list"] input') as Element);
  click(document.querySelector('[data-ui-id="list"] span') as Element);
  await t.program.whenIdle();
  // The matched <li>'s own data wins (index 2, not the input's 9); the input adds check.
  assert.deepEqual(t.payloads("onClick").map((p) => p.data), [{ index: "2", check: "" }, { index: "2" }]);
  // dispatch finds the element that has the data with its ancestors.
  t.program.send(UI, "dispatch", { id: "list", event: "click", data: { index: "2", check: "" } });
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("onClick")[2]?.data, { index: "2", check: "" });
});

test("ui-dom: a data-char element (a line break, a picture) is one character of a slot's offsets", async () => {
  const document = page();
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiDom, props: { document } }] }]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "mount", { id: "ed", tag: "div" });
  t.program.send(UI, "content", {
    id: "ed",
    nodes: [{ tag: "p", attrs: { "data-slot": "0" }, children: [{ tag: "span", text: "ab" }, { tag: "br", attrs: { "data-char": "\n" } }, { tag: "img", attrs: { "data-char": "\uFFFC" } }, { tag: "span", text: "cd" }] }],
  });
  for (const offset of [0, 2, 3, 4, 5, 6]) {
    t.program.send(UI, "setSelection", { id: "ed", anchorSlot: 0, anchorOffset: offset });
    await t.program.whenIdle();
    await t.request(UI, "getSelection", { id: "ed", reply: t.replyTo(`at${offset}`) });
    assert.equal(t.payloads(`at${offset}`)[0]?.anchorOffset, offset, `offset ${offset} reads back`);
  }
});

test("ui-dom: className is kept with the widget class, and content nodes take className", async () => {
  const document = page();
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiDom, props: { document } }] }]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "mount", { id: "ok", tag: "button", attrs: { class: "pc-button" }, className: "px-3" });
  t.program.send(UI, "attrs", { id: "ok", attrs: { class: "pc-button" } });
  t.program.send(UI, "content", { id: "ok", nodes: [{ tag: "span", className: "truncate", text: "Save" }] });
  await t.program.whenIdle();
  const button = document.querySelector('[data-ui-id="ok"]') as HTMLButtonElement;
  assert.equal(button.getAttribute("class"), "pc-button px-3");
  assert.equal(button.querySelector("span")?.getAttribute("class"), "truncate");
  t.program.end();
});
