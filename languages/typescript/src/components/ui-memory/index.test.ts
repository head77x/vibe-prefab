// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runUiConformance } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "./index.js";

runUiConformance("ui-memory", UiMemory, () => ({}));

test("ui-memory: inspect shows everything recorded about an element", async () => {
  const t = createTestProgram([{ id: "s", components: [{ key: "ui", type: UiMemory }] }]);
  const UI = { thing: "s", component: "ui" };
  t.program.send(UI, "mount", { id: "c", tag: "canvas", attrs: { role: "img" } });
  t.program.send(UI, "style", { id: "c", style: { color: "red" } });
  t.program.send(UI, "draw", { id: "c", commands: [{ op: "line", x1: 0, y1: 0, x2: 5, y2: 5, color: "#000" }] });
  await t.request(UI, "inspect", { id: "c", reply: t.replyTo("el") });
  const el = t.payloads("el")[0]?.element as { attrs: Record<string, string>; style: Record<string, string>; drawn: unknown[] };
  assert.deepEqual(el.attrs, { role: "img" });
  assert.deepEqual(el.style, { color: "red" });
  assert.equal(el.drawn.length, 1);
});
