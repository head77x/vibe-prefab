// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Progress } from "./index.js";

test("progress: position, StepIt, StepBy, and styles", async () => {
  const h = controlHarness(UiMemory, [{ id: "p", components: [{ key: "progress", type: Progress, props: { position: 30 } }] }]);
  await h.t.program.whenIdle();
  await h.call("p", "progress", "stepIt");
  await h.call("p", "progress", "stepBy", { delta: 100 });
  let el = await h.inspect("p");
  assert.equal(el?.attrs["aria-valuenow"], "100");
  assert.equal(el?.nodes[0]?.attrs?.value, "100");
  await h.call("p", "progress", "setPosition", { position: 40 });
  assert.equal((await h.inspect("p"))?.attrs["data-percent"], "40");
  await h.call("p", "progress", "setStyle", { style: "spinner" });
  el = await h.inspect("p");
  assert.equal(el?.nodes[0]?.attrs?.class, "pc-spinner");
  assert.equal(el?.attrs["aria-valuenow"], undefined);
});
