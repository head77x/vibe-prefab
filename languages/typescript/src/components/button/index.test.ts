// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { ImageList } from "../image-list/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Button, iconNode } from "./index.js";

test("button: clicks fire OnClick with the modal result and the handler's payload", async () => {
  const h = controlHarness(UiMemory, [{ id: "b", components: [{ key: "button", type: Button, props: { caption: "Save", modalResult: "ok", onClick: { ...PROBE_HANDLER, action: "run", payload: { name: "save" } } } }] }]);
  await h.t.program.whenIdle();
  const el = await h.inspect("b");
  assert.equal(el?.tag, "button");
  assert.equal(el?.text, "Save");
  await h.dispatch("b", "click");
  await h.call("b", "button", "click");
  assert.deepEqual(h.handled("run"), [
    { name: "save", sender: "b", modalResult: "ok", down: false },
    { name: "save", sender: "b", modalResult: "ok", down: false },
  ]);
});

test("button: a toggle (speed) button stays down, and default / cancel buttons answer Enter / Escape", async () => {
  const h = controlHarness(UiMemory, [
    { id: "bold", components: [{ key: "button", type: Button, props: { caption: "B", toggle: true, flat: true, onClick: PROBE_HANDLER } }] },
    { id: "ok", components: [{ key: "button", type: Button, props: { caption: "OK", kind: "default", onClick: { ...PROBE_HANDLER, action: "ok" } } }] },
    { id: "no", components: [{ key: "button", type: Button, props: { caption: "Cancel", kind: "cancel", onClick: { ...PROBE_HANDLER, action: "no" } } }] },
  ]);
  await h.t.program.whenIdle();
  await h.dispatch("bold", "click");
  assert.equal((await h.inspect("bold"))?.attrs["aria-pressed"], "true");
  assert.equal(h.handled("onClick")[0]?.down, true);
  await h.dispatch("@root", "keydown", { key: "Enter" });
  await h.dispatch("@root", "keydown", { key: "Escape" });
  await h.dispatch("@root", "keydown", { key: "a" });
  assert.equal(h.handled("ok").length, 1);
  assert.equal(h.handled("no").length, 1);
});

test("button: icons are images or text, and can come from an image list", async () => {
  assert.equal(iconNode("data:image/png;base64,xx")[0]?.tag, "img");
  assert.equal(iconNode("icons/save.svg")[0]?.tag, "img");
  assert.equal(iconNode("💾")[0]?.tag, "span");
  assert.deepEqual(iconNode(""), []);
  const h = controlHarness(UiMemory, [
    { id: "images", components: [{ key: "images", type: ImageList, props: { images: { open: "📂" } } }] },
    { id: "b", components: [{ key: "button", type: Button, props: { caption: "Open", images: { thing: "images", component: "images" }, imageName: "open" } }] },
  ]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("b"))?.text, "📂Open");
});

test("button: variant is written as data-variant", async () => {
  const h = controlHarness(UiMemory, [{ id: "b", components: [{ key: "button", type: Button, props: { caption: "Save", variant: "primary" } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("b"))?.attrs["data-variant"], "primary");
  await h.call("b", "button", "setVariant", { variant: "danger" });
  assert.equal((await h.inspect("b"))?.attrs["data-variant"], "danger");
});
