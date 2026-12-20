// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Calendar } from "./index.js";

type N = { tag: string; text?: string; attrs?: Record<string, string>; children?: N[] };
const days = (nodes: N[] = []) => (nodes[1]?.children?.[1]?.children ?? []).flatMap((tr) => tr.children ?? []);

test("calendar: shows the month of the date, Monday first if asked, and picks days", async () => {
  const h = controlHarness(UiMemory, [{ id: "c", components: [{ key: "cal", type: Calendar, props: { date: "2026-11-29", firstDayOfWeek: 1, onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  let nodes = (await h.inspect("c"))?.nodes as N[];
  assert.equal(nodes[0]?.children?.[1]?.text, "November 2026");
  assert.equal(nodes[1]?.children?.[0]?.children?.[0]?.children?.[0]?.text, "Mo");
  const cells = days(nodes);
  assert.equal(cells.length, 42);
  assert.equal(cells[0]?.attrs?.["data-date"], "2026-10-26");
  assert.equal(cells.find((d) => d.attrs?.["aria-selected"] === "true")?.attrs?.["data-date"], "2026-11-29");
  await h.dispatch("c", "click", { data: { date: "2026-11-03" } });
  assert.deepEqual(h.handled("onChange"), [{ sender: "c", date: "2026-11-03" }]);
  await h.dispatch("c", "click", { data: { move: "1" } });
  await h.call("c", "cal", "nextMonth");
  nodes = (await h.inspect("c"))?.nodes as N[];
  assert.equal(nodes[0]?.children?.[1]?.text, "January 2027");
});
