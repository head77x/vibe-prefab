// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { ScheduleView } from "./index.js";

test("schedule-view: week grid, agenda, slot and event selection, navigation", async () => {
  const h = controlHarness(UiMemory, [
    {
      id: "cal",
      components: [
        {
          key: "schedule",
          type: ScheduleView,
          props: {
            view: "week",
            date: "2026-12-28",
            hourStart: 9,
            hourEnd: 11,
            events: [
              { id: "e1", title: "Standup", start: "2026-12-28T09:00", end: "2026-12-28T10:00" },
              { id: "e2", title: "Holiday", start: "2026-12-28", end: "2026-12-28", allDay: true },
            ],
            onSelectSlot: PROBE_HANDLER,
            onSelectEvent: PROBE_HANDLER,
            onNavigate: PROBE_HANDLER,
          },
        },
      ],
    },
  ]);
  await h.t.program.whenIdle();
  let seen = await h.inspect("cal");
  assert.equal(seen?.attrs["data-view"], "week");
  await h.dispatch("cal", "click", { data: { event: "e1" } });
  await h.dispatch("cal", "click", { data: { slot: "2026-12-28T10:00", end: "2026-12-28T11:00" } });
  assert.deepEqual(h.handled("onSelectEvent"), [{ sender: "cal", id: "e1" }]);
  assert.equal(h.handled("onSelectSlot")[0]?.start, "2026-12-28T10:00");
  await h.call("cal", "schedule", "setView", { view: "agenda" });
  seen = await h.inspect("cal");
  assert.equal(seen?.attrs["data-view"], "agenda");
  await h.call("cal", "schedule", "next");
  assert.equal(h.handled("onNavigate").at(-1)?.date, "2027-01-04");
  await h.dispatch("cal", "click", { data: { view: "month" } });
  assert.equal((await h.inspect("cal"))?.attrs["data-view"], "month");
});
