// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Toast } from "./index.js";

test("toast: show, dismiss, clear, and auto-dismiss", async () => {
  const h = controlHarness(UiMemory, [{ id: "toasts", components: [{ key: "toast", type: Toast, props: { duration: 1000, onDismiss: PROBE_HANDLER } }] }]);
  await h.call("toasts", "toast", "show", { message: "Saved", severity: "success", id: "a" });
  await h.call("toasts", "toast", "show", { message: "Failed", severity: "error", id: "b", duration: 0 });
  let seen = await h.inspect("toasts");
  assert.equal(seen?.nodes?.length, 2);
  assert.equal(seen?.nodes?.[0]?.attrs?.["data-severity"], "success");
  await h.dispatch("toasts", "click", { data: { dismiss: "a" } });
  seen = await h.inspect("toasts");
  assert.equal(seen?.nodes?.length, 1);
  assert.deepEqual(h.handled("onDismiss"), [{ sender: "toasts", id: "a" }]);
  await h.call("toasts", "toast", "show", { message: "Soon", id: "c", duration: 500 });
  h.t.program.tick(1);
  await h.t.program.whenIdle();
  seen = await h.inspect("toasts");
  assert.equal(seen?.nodes?.length, 1, "duration 0 stays and the timed toast leaves");
  assert.equal(seen?.nodes?.[0]?.attrs?.["data-id"], "b");
  await h.call("toasts", "toast", "clear");
  seen = await h.inspect("toasts");
  assert.equal(seen?.nodes?.length, 0);
});
