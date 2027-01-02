// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { Label } from "../label/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Modal } from "./index.js";

test("modal: open, drawer mode, backdrop, and Escape", async () => {
  const h = controlHarness(UiMemory, [{ id: "dlg", components: [{ key: "modal", type: Modal, props: { title: "Share", onClose: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("dlg"))?.layout.visible, false);
  await h.call("dlg", "modal", "open");
  let seen = await h.inspect("dlg");
  assert.equal(seen?.layout.visible, true);
  assert.equal(seen?.attrs["data-mode"], "dialog");
  const heading = seen?.nodes?.[1] as { tag?: string; children?: { text?: string }[] } | undefined;
  assert.equal(heading?.tag, "header");
  assert.equal(heading?.children?.[0]?.text, "Share");
  await h.call("dlg", "modal", "close", { reason: "close" });
  assert.equal((await h.inspect("dlg"))?.layout.visible, false);
  assert.deepEqual(h.handled("onClose").at(-1), { sender: "dlg", reason: "close" });

  const drawer = controlHarness(UiMemory, [{ id: "side", components: [{ key: "modal", type: Modal, props: { mode: "drawer", side: "left", title: "Details", openOnStart: true, onClose: PROBE_HANDLER } }] }]);
  await drawer.t.program.whenIdle();
  seen = await drawer.inspect("side");
  assert.equal(seen?.attrs["data-mode"], "drawer");
  assert.equal(seen?.attrs["data-side"], "left");
  await drawer.dispatch("side", "click", { data: { backdrop: "" } });
  assert.equal((await drawer.inspect("side"))?.layout.visible, false);
  await drawer.call("side", "modal", "open");
  await drawer.dispatch("@root", "keydown", { key: "Escape" });
  assert.equal((await drawer.inspect("side"))?.layout.visible, false);
  assert.equal(drawer.handled("onClose").at(-1)?.reason, "escape");
});

test("modal: child controls sit in the panel below the title bar", async () => {
  const h = controlHarness(UiMemory, [
    { id: "dlg", components: [{ key: "control", type: Control, props: { width: 320, height: 240 } }, { key: "modal", type: Modal, props: { title: "Share", openOnStart: true } }] },
    { id: "body", components: [{ key: "control", type: Control, props: { parent: "dlg", align: "client" } }, { key: "label", type: Label, props: { caption: "Inside" } }] },
  ]);
  await h.t.program.whenIdle();
  const modal = await h.inspect("dlg");
  assert.equal(modal?.container.padding?.top, 56);
  assert.equal((modal?.nodes?.[1] as { tag?: string } | undefined)?.tag, "header");
  await h.call("body", "control", "getBounds", { reply: h.t.replyTo("b") });
  const bounds = (h.handled("b")[0] as { bounds: { left: number; top: number; width: number; height: number } }).bounds;
  assert.equal(bounds.top, 56);
  assert.ok(bounds.height > 0);
  assert.ok(bounds.top + 8 > 40, "the first child starts below the title");
});

test("modal: a drawer fills the viewport height and stays on its side", async () => {
  const h = controlHarness(UiMemory, [
    { id: "side", components: [{ key: "control", type: Control, props: { width: 360, height: 480 } }, { key: "modal", type: Modal, props: { mode: "drawer", side: "right", title: "More", openOnStart: true } }] },
    { id: "nav", components: [{ key: "control", type: Control, props: { parent: "side", left: 12, top: 12, width: 200, height: 40 } }, { key: "label", type: Label, props: { caption: "Wiki" } }] },
  ]);
  await h.t.program.whenIdle();
  await h.call("side", "control", "getBounds", { reply: h.t.replyTo("m") });
  const drawer = (h.handled("m")[0] as { bounds: { left: number; top: number; width: number; height: number } }).bounds;
  assert.equal(drawer.top, 0);
  assert.equal(drawer.height, 768);
  assert.equal(drawer.width, 360);
  assert.equal(drawer.left, 1024 - 360);
  await h.call("nav", "control", "getBounds", { reply: h.t.replyTo("n") });
  const child = (h.handled("n")[0] as { bounds: { top: number } }).bounds;
  assert.equal(child.top, 68);
});
