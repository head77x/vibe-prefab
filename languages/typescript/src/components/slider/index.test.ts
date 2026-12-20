// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Slider } from "./index.js";

test("slider: reports moves, clamps positions, and changes range", async () => {
  const h = controlHarness(UiMemory, [{ id: "s", components: [{ key: "slider", type: Slider, props: { max: 100, position: 50, onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const input = (await h.inspect("s"))?.nodes[0];
  assert.deepEqual([input?.attrs?.type, input?.attrs?.max, input?.attrs?.value], ["range", "100", "50"]);
  await h.dispatch("s", "input", { value: "75" });
  assert.deepEqual(h.handled("onChange"), [{ sender: "s", position: 75 }]);
  await h.call("s", "slider", "setPosition", { position: 500 });
  assert.equal((await h.inspect("s"))?.value, "100");
  await h.call("s", "slider", "setRange", { min: 0, max: 10 });
  assert.equal((await h.inspect("s"))?.nodes[0]?.attrs?.value, "10");
});
