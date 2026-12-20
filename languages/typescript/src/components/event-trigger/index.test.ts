// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { ROOT } from "../../interfaces/ui.js";
import { EventSystem } from "../event-system/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { EventTrigger, type TriggerEvent } from "./index.js";

const ALL: TriggerEvent[] = ["pointerEnter", "pointerExit", "pointerDown", "pointerUp", "pointerClick", "scroll", "beginDrag", "drag", "endDrag", "drop", "select", "deselect", "submit", "cancel", "move"];
const listen = (events: TriggerEvent[]) => events.map((event) => ({ event, handler: PROBE_HANDLER }));

const setup = () =>
  controlHarness(UiMemory, [
    { id: "events", components: [{ key: "event-system", type: EventSystem }] },
    { id: "card", components: [{ key: "trigger", type: EventTrigger, props: { triggers: listen(ALL) } }] },
    { id: "bin", components: [{ key: "trigger", type: EventTrigger, props: { triggers: listen(["drop", "pointerUp"]) } }] },
  ]);
/** One pointer event as the browser delivers it: first to the element's listeners, then to the page's. */
const pointer = async (h: ReturnType<typeof setup>, id: string | null, event: string, x: number, y: number) => {
  if (id) await h.dispatch(id, event, { x, y });
  await h.dispatch(ROOT, event, { x, y });
};
const events = (h: ReturnType<typeof setup>) => h.t.received.filter((r) => r.payload.sender).map((r) => `${r.payload.sender}:${r.action}`);

test("event-trigger: pointer events from its element reach the handlers by event", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.dispatch("card", "pointerenter");
  await pointer(h, "card", "pointerdown", 5, 5);
  await pointer(h, "card", "pointerup", 5, 5);
  await h.dispatch("card", "click", { x: 5, y: 5, button: 0 });
  await h.dispatch("card", "wheel");
  await h.dispatch("card", "pointerleave");
  assert.deepEqual(events(h), ["card:onPointerEnter", "card:onPointerDown", "card:onSelect", "card:onPointerUp", "card:onPointerClick", "card:onScroll", "card:onPointerExit"]);
  assert.deepEqual(h.handled("onPointerClick")[0], { sender: "card", event: "pointerClick", x: 5, y: 5, button: 0 });
});

test("event-trigger: a press that moves past the threshold drags, and drops on the trigger under the pointer", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await pointer(h, "card", "pointerdown", 100, 100);
  await pointer(h, null, "pointermove", 104, 103);
  assert.ok(!events(h).includes("card:onBeginDrag"));
  await pointer(h, null, "pointermove", 120, 100);
  await pointer(h, null, "pointermove", 150, 110);
  await h.t.request({ thing: "events", component: "event-system" }, "getState", { reply: h.t.replyTo("state") });
  assert.deepEqual(h.handled("state"), [{ selected: "card", dragging: "card" }]);
  await pointer(h, "bin", "pointerup", 150, 110);
  assert.deepEqual(events(h), ["card:onPointerDown", "card:onSelect", "card:onBeginDrag", "card:onDrag", "card:onDrag", "bin:onPointerUp", "bin:onDrop", "card:onEndDrag"]);
  assert.deepEqual(h.handled("onBeginDrag")[0], { sender: "card", event: "beginDrag", x: 100, y: 100 });
  assert.deepEqual(h.handled("onDrag").map((p) => [p.dx, p.dy]), [[20, 0], [30, 10]]);
  assert.deepEqual(h.handled("onDrop")[0], { sender: "bin", event: "drop", x: 150, y: 110, dragged: "card" });
  assert.equal(h.handled("onEndDrag")[0]?.dropped, "bin");
});

test("event-trigger: the selected trigger hears submit, cancel, and move; pressing nothing deselects", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await pointer(h, "card", "pointerdown", 1, 1);
  await pointer(h, "card", "pointerup", 1, 1);
  for (const key of ["Enter", "Escape", "ArrowLeft", "a"]) await h.dispatch(ROOT, "keydown", { key });
  await pointer(h, null, "pointerdown", 500, 500);
  await h.dispatch(ROOT, "keydown", { key: "Enter" });
  assert.deepEqual(events(h).slice(3), ["card:onSubmit", "card:onCancel", "card:onMove", "card:onDeselect"]);
  assert.equal(h.handled("onMove")[0]?.direction, "left");
});
