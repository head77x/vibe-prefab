// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Modal } from "./index.js";

test("modal: open, drawer mode, backdrop, and Escape", async () => {
  const h = controlHarness(UiMemory, [{ id: "dlg", components: [{ key: "modal", type: Modal, props: { title: "Share", onClose: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("dlg"))?.layout.visible, false);
  await h.call("dlg", "modal", "open");
  let seen = await h.inspect("dlg");
  assert.equal(seen?.layout.visible, true);
  assert.equal(seen?.attrs["data-mode"], "dialog");
  const heading = seen?.nodes?.[1] as { children?: { children?: { text?: string }[] }[] } | undefined;
  assert.equal(heading?.children?.[0]?.children?.[0]?.text, "Share");
  await h.call("dlg", "modal", "close", { reason: "close" });
  assert.equal((await h.inspect("dlg"))?.layout.visible, false);
  assert.deepEqual(h.handled("onClose").at(-1), { sender: "dlg", reason: "close" });

  const drawer = controlHarness(UiMemory, [{ id: "side", components: [{ key: "modal", type: Modal, props: { mode: "drawer", side: "left", title: "Details", openOnStart: true, onClose: PROBE_HANDLER } }] }]);
  await drawer.t.program.whenIdle();
  seen = await drawer.inspect("side");
  assert.equal(seen?.attrs["data-mode"], "drawer");
  assert.equal(seen?.attrs["data-side"], "left");
  await drawer.dispatch("side", "click", { data: { backdrop: "" } });
  assert.equal((await drawer.inspect("side"))?.layout.visible, false);
  await drawer.call("side", "modal", "open");
  await drawer.dispatch("@root", "keydown", { key: "Escape" });
  assert.equal((await drawer.inspect("side"))?.layout.visible, false);
  assert.equal(drawer.handled("onClose").at(-1)?.reason, "escape");
});
