// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { DatePicker } from "./index.js";

test("date-picker: date, time, and date-time fields with limits", async () => {
  const h = controlHarness(UiMemory, [
    { id: "d", components: [{ key: "date", type: DatePicker, props: { value: "2026-11-29", min: "2026-01-01", onChange: PROBE_HANDLER } }] },
    { id: "t", components: [{ key: "date", type: DatePicker, props: { kind: "datetime" } }] },
  ]);
  await h.t.program.whenIdle();
  const input = (await h.inspect("d"))?.nodes[0];
  assert.deepEqual([input?.attrs?.type, input?.attrs?.value, input?.attrs?.min], ["date", "2026-11-29", "2026-01-01"]);
  assert.equal((await h.inspect("t"))?.nodes[0]?.attrs?.type, "datetime-local");
  await h.dispatch("d", "change", { value: "2026-12-25" });
  assert.deepEqual(h.handled("onChange"), [{ sender: "d", value: "2026-12-25" }]);
  await h.call("d", "date", "setValue", { value: "2027-01-01" });
  assert.equal((await h.inspect("d"))?.value, "2027-01-01");
});
