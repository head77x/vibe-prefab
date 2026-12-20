// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Mask } from "./index.js";

test("mask: clips to a rectangle, rounded rectangle, ellipse, or image, optionally hiding its own graphic", async () => {
  const h = controlHarness(UiMemory, [{ id: "m", components: [{ key: "control", type: Control, props: { style: { background: "#123456" } } }, { key: "mask", type: Mask }] }]);
  await h.t.program.whenIdle();
  let s = (await h.inspect("m"))?.style;
  assert.equal(s?.overflow, "hidden");
  assert.equal(s?.background, "#123456", "a shown mask graphic keeps the control's background");
  assert.equal(s?.["border-radius"], undefined);
  await h.call("m", "mask", "setProps", { shape: "rounded", radius: 20, showMaskGraphic: false });
  s = (await h.inspect("m"))?.style;
  assert.equal(s?.["border-radius"], "20px");
  assert.equal(s?.background, "transparent");
  await h.call("m", "mask", "setProps", { shape: "ellipse", showMaskGraphic: true });
  s = (await h.inspect("m"))?.style;
  assert.equal(s?.["clip-path"], "ellipse(50% 50% at 50% 50%)");
  assert.equal(s?.background, undefined);
  await h.call("m", "mask", "setProps", { shape: "image", image: "data:image/png;base64,AAAA" });
  s = (await h.inspect("m"))?.style;
  assert.equal(s?.["mask-image"], 'url("data:image/png;base64,AAAA")');
  assert.equal(s?.["clip-path"], undefined);
  await h.call("m", "mask", "setProps", { shape: "rect", softness: 8 });
  s = (await h.inspect("m"))?.style;
  assert.match(s?.["mask-image"] ?? "", /linear-gradient\(to right, transparent, #000 8px/);
  assert.equal(s?.["mask-composite"], "intersect");
});
