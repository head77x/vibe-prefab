// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Avatar } from "./index.js";

test("avatar: initials, image, presence, and click", async () => {
  const h = controlHarness(UiMemory, [{ id: "who", components: [{ key: "avatar", type: Avatar, props: { name: "Ada Lovelace", presence: "online", onClick: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  let seen = await h.inspect("who");
  assert.equal(seen?.attrs["aria-label"], "Ada Lovelace");
  assert.equal(seen?.nodes?.[0]?.text, "AL");
  assert.equal(seen?.nodes?.[1]?.attrs?.["data-presence"], "online");
  await h.call("who", "avatar", "setProps", { src: "https://example.test/ada.png", presence: "busy" });
  seen = await h.inspect("who");
  assert.equal(seen?.nodes?.[0]?.tag, "img");
  assert.equal(seen?.attrs["data-presence"], "busy");
  await h.dispatch("who", "click");
  assert.deepEqual(h.handled("onClick"), [{ sender: "who" }]);
});
