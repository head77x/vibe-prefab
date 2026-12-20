// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Memo } from "./index.js";

test("memo: lines are added, typing fires OnChange, and read-only can be switched", async () => {
  const h = controlHarness(UiMemory, [{ id: "m", components: [{ key: "memo", type: Memo, props: { text: "first", onChange: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("m"))?.tag, "textarea");
  await h.call("m", "memo", "append", { line: "second" });
  assert.equal((await h.inspect("m"))?.value, "first\nsecond");
  await h.dispatch("m", "input", { value: "typed" });
  assert.deepEqual(h.handled("onChange"), [{ sender: "m", text: "typed" }]);
  await h.call("m", "memo", "setReadOnly", { readOnly: true });
  assert.equal((await h.inspect("m"))?.attrs.readonly, "");
  await h.call("m", "memo", "clear");
  assert.equal((await h.inspect("m"))?.value, "");
});
