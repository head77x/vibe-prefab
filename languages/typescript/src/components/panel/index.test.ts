// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Panel } from "./index.js";

const child = (id: string, parent: string, props: Record<string, unknown> = {}) => ({ id, components: [{ key: "control", type: Control, props: { parent, width: 50, height: 20, ...props } }] });

test("panel: a group box frames its caption and keeps children below it", async () => {
  const h = controlHarness(UiMemory, [
    { id: "box", components: [{ key: "control", type: Control, props: { width: 200, height: 100 } }, { key: "panel", type: Panel, props: { caption: "Options", frame: "group", padding: 4 } }] },
    child("a", "box", { align: "client" }),
  ]);
  await h.t.program.whenIdle();
  const el = await h.inspect("box");
  assert.equal(el?.attrs["data-frame"], "group");
  assert.equal(el?.nodes[0]?.text, "Options");
  await h.call("a", "control", "getBounds", { reply: h.t.replyTo("b") });
  assert.deepEqual((h.handled("b")[0] as { bounds: unknown }).bounds, { left: 4, top: 12, width: 192, height: 84 });
});

test("panel: flow, grid, and stack layouts are passed to the ui", async () => {
  const h = controlHarness(UiMemory, [{ id: "p", components: [{ key: "panel", type: Panel, props: { layout: "grid", columns: 3, gap: 6, padding: 8 } }] }]);
  await h.t.program.whenIdle();
  assert.deepEqual((await h.inspect("p"))?.container, { mode: "grid", padding: { top: 8, right: 8, bottom: 8, left: 8 }, gap: 6, columns: 3, direction: "vertical", active: 0 });
  await h.call("p", "panel", "setLayout", { layout: "stack", direction: "horizontal" });
  const c = (await h.inspect("p"))?.container as { mode: string; direction?: string };
  assert.deepEqual([c.mode, c.direction], ["stack", "horizontal"]);
});

test("panel: cards show one child at a time (TCardPanel)", async () => {
  const h = controlHarness(UiMemory, [
    { id: "cards", components: [{ key: "control", type: Control, props: { width: 100, height: 100 } }, { key: "panel", type: Panel, props: { layout: "cards", onCardChange: PROBE_HANDLER } }] },
    child("one", "cards"),
    child("two", "cards"),
  ]);
  await h.t.program.whenIdle();
  const visible = async (id: string) => {
    await h.t.request({ thing: "ui", component: "ui" }, "get", { id, reply: h.t.replyTo(`v-${id}`) });
    return h.handled(`v-${id}`).at(-1)?.visible;
  };
  assert.deepEqual([await visible("one"), await visible("two")], [true, false]);
  await h.call("cards", "panel", "setActiveCard", { index: 1 });
  assert.deepEqual([await visible("one"), await visible("two")], [false, true]);
  assert.deepEqual(h.handled("onCardChange"), [{ sender: "cards", activeCard: 1 }]);
});
