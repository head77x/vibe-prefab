// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { CanvasGroup } from "./index.js";

const setup = (props: Record<string, unknown> = {}) =>
  controlHarness(UiMemory, [{ id: "hud", components: [{ key: "control", type: Control, props: { opacity: 0.8 } }, { key: "group", type: CanvasGroup, props }] }]);

test("canvas-group: alpha, interactable, and blocksRaycasts style the element without touching the control's opacity", async () => {
  const h = setup({ alpha: 0.5, interactable: false, blocksRaycasts: false });
  await h.t.program.whenIdle();
  const el = await h.inspect("hud");
  assert.equal(el?.style.filter, "opacity(0.5)");
  assert.equal(el?.style.opacity, "0.8");
  assert.equal(el?.style["pointer-events"], "none");
  assert.equal(el?.attrs.inert, "");
  await h.call("hud", "group", "setProps", { alpha: 1, interactable: true, blocksRaycasts: true });
  const after = await h.inspect("hud");
  assert.equal(after?.style.filter, undefined);
  assert.equal(after?.style["pointer-events"], undefined);
  assert.equal(after?.attrs.inert, undefined);
});

test("canvas-group: fade animates alpha over its duration and reports its state", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.call("hud", "group", "fade", { to: 0, duration: 1 });
  for (let i = 0; i < 5; i++) h.t.program.tick(0.1);
  await h.call("hud", "group", "getState", { reply: h.t.replyTo("mid") });
  const mid = h.handled("mid")[0] as { alpha: number; fading: boolean };
  assert.ok(Math.abs(mid.alpha - 0.5) < 1e-9 && mid.fading);
  for (let i = 0; i < 6; i++) h.t.program.tick(0.1);
  await h.call("hud", "group", "getState", { reply: h.t.replyTo("end") });
  assert.deepEqual(h.handled("end")[0], { alpha: 0, interactable: true, blocksRaycasts: true, fading: false });
  assert.equal((await h.inspect("hud"))?.style.filter, "opacity(0)");
  await h.call("hud", "group", "fade", { to: 1, duration: 0 });
  assert.equal((await h.inspect("hud"))?.style.filter, undefined);
});
