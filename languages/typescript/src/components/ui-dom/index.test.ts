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
