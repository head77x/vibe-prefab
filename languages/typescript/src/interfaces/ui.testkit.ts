// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram, PROBE } from "../framework/testing.js";
import { ROOT } from "./ui.js";

const UI = { thing: "screen", component: "ui" };

/**
 * Shared conformance tests for the ui interface. `props` gives a fresh ui whose top level is 1024 x 768
 * (ui-memory's default; ui-dom tests pass a document of that window size).
 */
export function runUiConformance(name: string, type: ComponentClass, props: () => Record<string, unknown>): void {
  const setup = () => {
    const t = createTestProgram([{ id: "screen", components: [{ key: "ui", type, props: props() }] }]);
    const send = (action: string, payload: Record<string, unknown>) => t.program.send(UI, action, payload);
    let n = 0;
    const get = async (id: string) => {
      const name = `got${n++}`;
      await t.request(UI, "get", { id, reply: t.replyTo(name) });
      return t.payloads(name)[0] as { exists: boolean; tag: string; value: string; checked: boolean; visible: boolean; bounds: { left: number; top: number; width: number; height: number }; text: string; preferred: { width: number; height: number }; parent: string | null; box: { left: number; top: number; width: number; height: number }; parentSize: { width: number; height: number } };
    };
    return { t, send, get };
  };

  test(`${name}: mounts elements, sets field values, and reports them`, async () => {
    const { t, send, get } = setup();
    send("mount", { id: "name", tag: "input", attrs: { type: "text" } });
    send("setValue", { id: "name", value: "Ada" });
    send("mount", { id: "agree", tag: "input", attrs: { type: "checkbox" } });
    send("setValue", { id: "agree", checked: true });
    await t.program.whenIdle();
    const name = await get("name");
    assert.deepEqual([name.exists, name.tag, name.value], [true, "input", "Ada"]);
    assert.equal((await get("agree")).checked, true);
    assert.equal((await get("missing")).exists, false);
  });

  test(`${name}: aligns children like the VCL: top, bottom, left, right, then client`, async () => {
    const { t, send, get } = setup();
    send("layout", { id: "form", left: 10, top: 20, width: 400, height: 300 });
    for (const [id, align, size] of [["toolbar", "top", 30], ["status", "bottom", 20], ["tree", "left", 50], ["props", "right", 60], ["body", "client", 0]] as const) {
      send("setParent", { id, parent: "form" });
      send("layout", { id, align, width: size, height: size });
    }
    await t.program.whenIdle();
    assert.deepEqual((await get("form")).bounds, { left: 10, top: 20, width: 400, height: 300 });
    assert.deepEqual((await get("toolbar")).bounds, { left: 0, top: 0, width: 400, height: 30 });
    assert.deepEqual((await get("status")).bounds, { left: 0, top: 280, width: 400, height: 20 });
    assert.deepEqual((await get("tree")).bounds, { left: 0, top: 30, width: 50, height: 250 });
    assert.deepEqual((await get("props")).bounds, { left: 340, top: 30, width: 60, height: 250 });
    assert.deepEqual((await get("body")).bounds, { left: 50, top: 30, width: 290, height: 250 });
  });

  test(`${name}: padding shifts aligned children; hidden children take no space`, async () => {
    const { t, send, get } = setup();
    send("layout", { id: "panel", width: 200, height: 100 });
    send("container", { id: "panel", container: { mode: "absolute", padding: { top: 24, left: 4, right: 4, bottom: 4 } } });
    send("setParent", { id: "a", parent: "panel" });
    send("layout", { id: "a", align: "top", height: 10, visible: false });
    send("setParent", { id: "b", parent: "panel" });
    send("layout", { id: "b", align: "client" });
    await t.program.whenIdle();
    assert.deepEqual((await get("b")).bounds, { left: 4, top: 24, width: 192, height: 72 });
    assert.equal((await get("a")).visible, false);
  });

  test(`${name}: cards show only the active child`, async () => {
    const { t, send, get } = setup();
    send("layout", { id: "pages", width: 300, height: 200 });
    for (const id of ["p1", "p2", "p3"]) send("setParent", { id, parent: "pages" });
    send("container", { id: "pages", container: { mode: "cards", active: 1 } });
    await t.program.whenIdle();
    assert.deepEqual(await Promise.all(["p1", "p2", "p3"].map(async (id) => (await get(id)).visible)), [false, true, false]);
    assert.deepEqual((await get("p2")).bounds, { left: 0, top: 0, width: 300, height: 200 });
  });

  test(`${name}: text and content replace an element's own content, keeping child controls`, async () => {
    const { t, send, get } = setup();
    send("mount", { id: "box", tag: "div" });
    send("setParent", { id: "child", parent: "box" });
    send("mount", { id: "child", tag: "span" });
    send("text", { id: "child", text: "kid" });
    send("text", { id: "box", text: "first" });
    send("content", { id: "box", nodes: [{ tag: "b", text: "Hello " }, { tag: "i", children: [{ tag: "#text", text: "world" }] }] });
    await t.program.whenIdle();
    assert.match((await get("box")).text, /^Hello world/);
    assert.equal((await get("child")).exists, true);
  });

  test(`${name}: listeners hear dispatched events with values, keys, and data`, async () => {
    const { t, send } = setup();
    send("mount", { id: "go", tag: "button" });
    send("mount", { id: "field", tag: "input" });
    send("mount", { id: "list", tag: "ul" });
    send("content", { id: "list", nodes: [{ tag: "li", attrs: { "data-index": "0" }, text: "a" }, { tag: "li", attrs: { "data-index": "1" }, text: "b" }] });
    send("listen", { id: "go", event: "click", to: { thing: "probe", component: "probe" }, action: "clicked" });
    send("listen", { id: "field", event: "input", to: { thing: "probe", component: "probe" }, action: "typed" });
    send("listen", { id: "list", event: "click", to: { thing: "probe", component: "probe" }, action: "picked", selector: "[data-index]" });
    send("listen", { id: ROOT, event: "keydown", to: { thing: "probe", component: "probe" }, action: "key" });
    send("listen", { id: "go", event: "wheel", to: { thing: "probe", component: "probe" }, action: "wheeled" });
    await t.program.whenIdle();
    send("dispatch", { id: "go", event: "wheel", deltaY: 120 });
    send("dispatch", { id: "go", event: "click" });
    send("dispatch", { id: "field", event: "input", value: "hi" });
    send("dispatch", { id: "list", event: "click", data: { index: "1" } });
    send("dispatch", { id: ROOT, event: "keydown", key: "F1" });
    await t.program.whenIdle();
    assert.equal(t.payloads("clicked")[0]?.id, "go");
    assert.equal(t.payloads("wheeled")[0]?.deltaY, 120);
    assert.equal(t.payloads("typed")[0]?.value, "hi");
    assert.equal((t.payloads("picked")[0]?.data as Record<string, string>).index, "1");
    assert.equal(t.payloads("key")[0]?.key, "F1");
  });

  test(`${name}: FireMonkey aligns: margins, center, fit, scale, contents, and anchors`, async () => {
    const { t, send, get } = setup();
    send("layout", { id: "form", width: 400, height: 300 });
    const child = (id: string, layout: Record<string, unknown>) => {
      send("setParent", { id, parent: "form" });
      send("layout", { id, ...layout });
    };
    child("bar", { align: "top", height: 40, margins: { left: 5, top: 5, right: 5, bottom: 5 } });
    child("middle", { align: "center", width: 100, height: 50 });
    child("photo", { align: "fit", width: 200, height: 100 });
    child("scaled", { align: "scale", width: 100, height: 100 });
    child("cover", { align: "contents" });
    child("pinned", { align: "none", left: 0, top: 0, width: 80, height: 20, anchors: ["right", "bottom"], right: 10, bottom: 10 });
    child("stretched", { align: "none", left: 20, top: 0, width: 80, height: 20, anchors: ["left", "top", "right"], right: 30 });
    await t.program.whenIdle();
    assert.deepEqual((await get("bar")).bounds, { left: 5, top: 5, width: 390, height: 40 });
    // The space left below the bar is 400 x 250, starting at y = 50.
    assert.deepEqual((await get("middle")).bounds, { left: 150, top: 150, width: 100, height: 50 });
    assert.deepEqual((await get("photo")).bounds, { left: 0, top: 75, width: 400, height: 200 });
    assert.deepEqual((await get("scaled")).bounds, { left: 75, top: 50, width: 100, height: 100, scale: 2.5 });
    assert.deepEqual((await get("cover")).bounds, { left: 0, top: 0, width: 400, height: 300 });
    assert.deepEqual((await get("pinned")).bounds, { left: 310, top: 270, width: 80, height: 20 });
    assert.deepEqual((await get("stretched")).bounds, { left: 20, top: 0, width: 350, height: 20 });
  });

  test(`${name}: media commands: seek and state`, async () => {
    const { t, send } = setup();
    send("mount", { id: "player", tag: "video" });
    send("media", { id: "player", command: "seek", time: 3 });
    await t.request(UI, "media", { id: "player", command: "state", reply: t.replyTo("state") });
    const state = t.payloads("state")[0] as { time: number; paused: boolean };
    assert.equal(state.time, 3);
    assert.equal(state.paused, true);
    send("mount", { id: "box", tag: "div" });
    await t.request(UI, "media", { id: "box", command: "state", reply: t.replyTo("none") });
    assert.equal(typeof (t.payloads("none")[0] as { error?: string }).error === "string" || (t.payloads("none")[0] as { paused?: boolean }).paused === true, true);
  });

  test(`${name}: preferred size reaches past every visible child control`, async () => {
    const { send, get } = setup();
    send("mount", { id: "box", tag: "div" });
    send("layout", { id: "box", left: 0, top: 0, width: 40, height: 40 });
    send("mount", { id: "kid", tag: "div" });
    send("setParent", { id: "kid", parent: "box" });
    send("layout", { id: "kid", left: 10, top: 20, width: 100, height: 30 });
    send("mount", { id: "ghost", tag: "div" });
    send("setParent", { id: "ghost", parent: "box" });
    send("layout", { id: "ghost", left: 300, top: 300, width: 10, height: 10, visible: false });
    const { preferred, parentSize } = await get("box");
    const kid = await get("kid");
    assert.equal(kid.parent, "box");
    assert.deepEqual(kid.parentSize, { width: 40, height: 40 });
    assert.equal((await get("box")).parent, null);
    assert.ok(parentSize.width > 0 && parentSize.height > 0);
    assert.ok(preferred.width >= 110 && preferred.width < 300, `width ${preferred.width}`);
    assert.ok(preferred.height >= 50 && preferred.height < 300, `height ${preferred.height}`);
  });

  test(`${name}: hitTest answers the elements under a point, topmost first; get answers boxes from the top level`, async () => {
    const { t, send, get } = setup();
    send("mount", { id: "form", tag: "div" });
    send("layout", { id: "form", left: 100, top: 50, width: 300, height: 200 });
    for (const [id, left] of [["a", 10], ["b", 60]] as const) {
      send("mount", { id, tag: "div" });
      send("setParent", { id, parent: "form" });
      send("layout", { id, left, top: 20, width: 80, height: 30 });
    }
    send("mount", { id: "gone", tag: "div" });
    send("layout", { id: "gone", left: 100, top: 50, width: 300, height: 200, visible: false });
    await t.program.whenIdle();
    assert.deepEqual((await get("b")).box, { left: 160, top: 70, width: 80, height: 30 });
    for (const [x, y, name] of [[170, 80, "h1"], [115, 75, "h2"], [120, 200, "h3"], [5, 5, "h4"]] as const) await t.request(UI, "hitTest", { x, y, reply: t.replyTo(name) });
    assert.deepEqual(t.payloads("h1")[0]?.ids, ["b", "a", "form"]);
    assert.deepEqual(t.payloads("h2")[0]?.ids, ["a", "form"]);
    assert.deepEqual(t.payloads("h3")[0]?.ids, ["form"]);
    assert.deepEqual(t.payloads("h4")[0]?.ids, []);
  });

  test(`${name}: unmount removes an element and its children`, async () => {
    const { t, send, get } = setup();
    send("mount", { id: "outer", tag: "div" });
    send("setParent", { id: "inner", parent: "outer" });
    await t.program.whenIdle();
    send("unmount", { id: "outer" });
    await t.program.whenIdle();
    assert.equal((await get("outer")).exists, false);
    assert.equal((await get("inner")).exists, false);
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: sets and reads a text selection by slot offsets`, async () => {
    const { t, send } = setup();
    send("mount", { id: "edit", tag: "div" });
    send("content", {
      id: "edit",
      nodes: [
        { tag: "p", attrs: { "data-slot": "0" }, children: [{ tag: "span", text: "Hello" }] },
        { tag: "p", attrs: { "data-slot": "1" }, children: [{ tag: "span", text: "World" }] },
      ],
    });
    send("setSelection", { id: "edit", anchorSlot: 0, anchorOffset: 1, focusSlot: 1, focusOffset: 3 });
    await t.program.whenIdle();
    await t.request(UI, "getSelection", { id: "edit", reply: t.replyTo("sel") });
    assert.deepEqual(t.payloads("sel")[0], { anchorSlot: 0, anchorOffset: 1, focusSlot: 1, focusOffset: 3 });
  });

  test(`${name}: an IME composition is heard once, at its end, and redraws wait for it`, async () => {
    const { t, send, get } = setup();
    send("mount", { id: "edit", tag: "div", attrs: { contenteditable: "true" } });
    send("content", { id: "edit", nodes: [{ tag: "p", attrs: { "data-slot": "0" }, children: [{ tag: "span", text: "A" }] }] });
    send("listen", { id: "edit", event: "beforeinput", to: PROBE, action: "typed", preserveComposition: true });
    for (const event of ["compositionstart", "compositionend"]) send("listen", { id: "edit", event, to: PROBE, action: "composed" });
    send("setSelection", { id: "edit", anchorSlot: 0, anchorOffset: 1 });
    await t.program.whenIdle();
    send("dispatch", { id: "edit", event: "compositionstart", value: "" });
    send("dispatch", { id: "edit", event: "beforeinput", inputType: "insertCompositionText", value: "한" });
    send("dispatch", { id: "edit", event: "beforeinput", inputType: "insertText", value: "x" });
    send("content", { id: "edit", nodes: [{ tag: "p", attrs: { "data-slot": "0" }, children: [{ tag: "span", text: "B" }] }] });
    await t.program.whenIdle();
    assert.equal((await get("edit")).text, "A", "a redraw waits while the composition runs");
    assert.deepEqual(t.payloads("typed"), [], "typing inside a composition is not heard");
    send("dispatch", { id: "edit", event: "compositionend", value: "한" });
    await t.program.whenIdle();
    assert.equal((await get("edit")).text, "B", "the held redraw lands when the composition ends");
    const composed = t.payloads("composed");
    assert.deepEqual(composed.map((p) => [p.event, p.value]), [["compositionstart", ""], ["compositionend", "한"]]);
    assert.equal((composed[1]?.data as Record<string, string>).offset, "1", "compositionend names the caret where it began");
    send("dispatch", { id: "edit", event: "beforeinput", inputType: "insertText", value: "한" });
    send("dispatch", { id: "edit", event: "beforeinput", inputType: "insertText", value: "b" });
    await t.program.whenIdle();
    assert.deepEqual(t.payloads("typed").map((p) => [p.inputType, p.value]), [["insertText", "b"]], "a repeat of the committed text is dropped");
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: className is kept with the widget class, content nodes take className, and getViewport answers the breakpoint`, async () => {
    const { t, send } = setup();
    send("mount", { id: "go", tag: "button", attrs: { class: "pc-button" }, className: "px-3 rounded-md" });
    send("attrs", { id: "go", attrs: { class: "pc-button" } });
    send("content", { id: "go", nodes: [{ tag: "span", className: "truncate", text: "Save" }] });
    await t.program.whenIdle();
    await t.request(UI, "getViewport", { reply: t.replyTo("vp") });
    const vp = t.payloads("vp")[0] as { width: number; height: number; breakpoint: string };
    assert.ok(vp.width > 0 && vp.height > 0);
    assert.equal(vp.breakpoint, vp.width < 768 ? "sm" : vp.width < 1024 ? "md" : "lg");
    send("attrs", { id: "go", attrs: {}, className: "flex gap-2" });
    await t.program.whenIdle();
    assert.deepEqual(t.errors, []);
  });
}

/**
 * A Program for testing control components headlessly: a ui-memory Thing "ui" plus the given Things.
 * Event handler properties can point at the probe: { thing: "probe", component: "probe" }.
 */
export function controlHarness(uiType: ComponentClass, things: { id: string; components: { key: string; type: ComponentClass; props?: Record<string, unknown> }[] }[]) {
  const t = createTestProgram([{ id: "ui", components: [{ key: "ui", type: uiType }] }, ...things]);
  const UIA = { thing: "ui", component: "ui" };
  let n = 0;
  const inspect = async (id: string) => {
    const name = `inspect${n++}`;
    await t.request(UIA, "inspect", { id, reply: t.replyTo(name) });
    return t.payloads(name)[0]?.element as {
      tag: string;
      attrs: Record<string, string>;
      style: Record<string, string>;
      text: string;
      nodes: { tag: string; attrs?: Record<string, string>; text?: string; children?: unknown[] }[];
      value: string;
      checked: boolean;
      parent: string | null;
      drawn: unknown[];
      container: { mode: string; active?: number; padding?: Record<string, number> };
      layout: { visible: boolean; width: number; height: number; left: number; top: number; align: string };
    } | null;
  };
  const dispatch = async (id: string, event: string, extra: Record<string, unknown> = {}) => t.request(UIA, "dispatch", { id, event, ...extra });
  const call = async (thing: string, component: string, action: string, payload: Record<string, unknown> = {}) => t.request({ thing, component }, action, payload);
  return { t, inspect, dispatch, call, handled: (action: string) => t.payloads(action) };
}

export const PROBE_HANDLER = { thing: "probe", component: "probe" };
