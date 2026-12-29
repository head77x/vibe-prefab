// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { UiMemory } from "../ui-memory/index.js";
import { Control } from "./index.js";

function setup() {
  const t = createTestProgram([
    { id: "ui", components: [{ key: "ui", type: UiMemory }] },
    { id: "form", components: [{ key: "control", type: Control, props: { left: 10, top: 10, width: 400, height: 300 } }] },
    { id: "bar", components: [{ key: "control", type: Control, props: { parent: "form", align: "top", height: 32, hint: "Tools", style: { background: "#eee" } } }] },
    { id: "body", components: [{ key: "control", type: Control, props: { parent: "form", align: "client", enabled: false } }] },
  ]);
  const inspect = async (id: string) => {
    await t.request({ thing: "ui", component: "ui" }, "inspect", { id, reply: t.replyTo(`i-${id}`) });
    return t.payloads(`i-${id}`).at(-1)?.element as { parent: string; attrs: Record<string, string>; style: Record<string, string> };
  };
  const bounds = async (id: string) => {
    await t.request({ thing: id, component: "control" }, "getBounds", { reply: t.replyTo(`b-${id}`) });
    return (t.payloads(`b-${id}`).at(-1) as { bounds: unknown; visible: boolean });
  };
  return { t, inspect, bounds };
}

test("control: places itself in its parent, aligns, and sets hint, enabled, and style", async () => {
  const { t, inspect, bounds } = setup();
  await t.program.whenIdle();
  assert.deepEqual((await bounds("bar")).bounds, { left: 0, top: 0, width: 400, height: 32 });
  assert.deepEqual((await bounds("body")).bounds, { left: 0, top: 32, width: 400, height: 268 });
  const bar = await inspect("bar");
  assert.equal(bar.parent, "form");
  assert.equal(bar.attrs.title, "Tools");
  assert.equal(bar.style.background, "#eee");
  assert.equal((await inspect("body")).attrs.disabled, "");
});

test("control: setBounds, hide/show, setEnabled, setAlign, and destroy", async () => {
  const { t, inspect, bounds } = setup();
  const C = (id: string) => ({ thing: id, component: "control" });
  await t.request(C("bar"), "hide");
  assert.deepEqual((await bounds("body")).bounds, { left: 0, top: 0, width: 400, height: 300 }, "a hidden top bar frees its space");
  await t.request(C("bar"), "show");
  await t.request(C("body"), "setEnabled", { enabled: true });
  assert.equal((await inspect("body")).attrs.disabled, undefined);
  await t.request(C("form"), "setBounds", { width: 500 });
  assert.deepEqual((await bounds("bar")).bounds, { left: 0, top: 0, width: 500, height: 32 });
  await t.request(C("bar"), "setAlign", { align: "bottom" });
  assert.deepEqual((await bounds("bar")).bounds, { left: 0, top: 268, width: 500, height: 32 });
  t.program.destroyThing("bar");
  await t.program.whenIdle();
  assert.equal(await inspect("bar"), null);
});

test("control: FireMonkey margins, anchors, rotation, scale, and opacity", async () => {
  const { t, inspect, bounds } = setup();
  await t.program.whenIdle();
  await t.request({ thing: "bar", component: "control" }, "setMargins", { margins: { left: 4, top: 4, right: 4, bottom: 4 } });
  assert.deepEqual((await bounds("bar")).bounds, { left: 4, top: 4, width: 392, height: 32 });
  await t.request({ thing: "body", component: "control" }, "setAlign", { align: "none" });
  await t.request({ thing: "body", component: "control" }, "setBounds", { left: 0, top: 0, width: 50, height: 20 });
  await t.request({ thing: "body", component: "control" }, "setAnchors", { anchors: ["right", "bottom"], right: 5, bottom: 5 });
  assert.deepEqual((await bounds("body")).bounds, { left: 345, top: 275, width: 50, height: 20 });
  await t.request({ thing: "body", component: "control" }, "setTransform", { rotationAngle: 45, scale: 1.5, opacity: 2 });
  const style = (await inspect("body")).style;
  assert.deepEqual([style.rotate, style.scale, style.opacity], ["45deg", "1.5", undefined]);
  await t.request({ thing: "body", component: "control" }, "setTransform", { opacity: 0.5, rotationAngle: 0 });
  const after = (await inspect("body")).style;
  assert.deepEqual([after.rotate, after.opacity], [undefined, "0.5"]);
});

test("control: className is applied and kept with a later widget class", async () => {
  const t = createTestProgram([
    { id: "ui", components: [{ key: "ui", type: UiMemory }] },
    { id: "go", components: [{ key: "control", type: Control, props: { className: "px-3" } }] },
  ]);
  await t.program.whenIdle();
  t.program.send({ thing: "ui", component: "ui" }, "mount", { id: "go", tag: "button", attrs: { class: "pc-button" } });
  await t.program.whenIdle();
  await t.request({ thing: "ui", component: "ui" }, "inspect", { id: "go", reply: t.replyTo("el") });
  const el = t.payloads("el")[0]?.element as { attrs: Record<string, string> };
  assert.equal(el.attrs.class, "pc-button px-3");
  await t.request({ thing: "go", component: "control" }, "setClassName", { className: "flex" });
  await t.request({ thing: "ui", component: "ui" }, "inspect", { id: "go", reply: t.replyTo("el2") });
  assert.equal((t.payloads("el2")[0]?.element as { attrs: Record<string, string> }).attrs.class, "pc-button flex");
});
