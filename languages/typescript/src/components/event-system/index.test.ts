// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { ROOT } from "../../interfaces/ui.js";
import { PROBE } from "../../framework/testing.js";
import { UiMemory } from "../ui-memory/index.js";
import { EventSystem } from "./index.js";

const ES = { thing: "events", component: "event-system" };
const other = { thing: "x", component: "y" };

test("event-system: selection moves between objects and updateSelected goes to the selected one", async () => {
  const h = controlHarness(UiMemory, [{ id: "events", components: [{ key: "event-system", type: EventSystem, props: { sendUpdateSelected: true } }] }]);
  await h.t.program.whenIdle();
  await h.t.request(ES, "setSelected", { to: PROBE });
  h.t.program.tick(1 / 60);
  await h.t.program.whenIdle();
  await h.t.request(ES, "setSelected", { to: other });
  h.t.program.tick(1 / 60);
  await h.t.program.whenIdle();
  assert.deepEqual(h.handled("onSystemEvent").map((p) => p.event), ["select", "updateSelected", "deselect"]);
  assert.equal(h.t.undelivered.filter((m) => m.to.thing === "x").map((m) => m.payload.event).join(), "select,updateSelected");
});

test("event-system: a press without movement past the threshold is no drag", async () => {
  const h = controlHarness(UiMemory, [{ id: "events", components: [{ key: "event-system", type: EventSystem, props: { dragThreshold: 50 } }] }]);
  await h.t.program.whenIdle();
  await h.t.request(ES, "press", { to: PROBE });
  await h.dispatch(ROOT, "pointerdown", { x: 0, y: 0 });
  await h.dispatch(ROOT, "pointermove", { x: 30, y: 30 });
  await h.dispatch(ROOT, "pointerup", { x: 30, y: 30 });
  assert.deepEqual(h.handled("onSystemEvent").map((p) => p.event), ["select"]);
});
