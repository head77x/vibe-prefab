// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Effect, effectStyle } from "./index.js";

test("effect: each FireMonkey effect becomes CSS", () => {
  assert.deepEqual(effectStyle([]), { filter: null, "box-shadow": null, "-webkit-box-reflect": null });
  assert.equal(effectStyle([{ kind: "shadow", distance: 4, direction: 90, softness: 2, color: "#000" }]).filter, "drop-shadow(0.0px 4.0px 2px #000)");
  assert.equal(effectStyle([{ kind: "glow", color: "red" }, { kind: "blur", softness: 1 }, { kind: "monochrome" }, { kind: "hueRotate", angle: 90 }]).filter, "drop-shadow(0 0 6px red) blur(1px) grayscale(1) hue-rotate(90deg)");
  assert.equal(effectStyle([{ kind: "innerGlow", color: "#0f0", softness: 5 }])["box-shadow"], "inset 0 0 5px #0f0");
  assert.match(String(effectStyle([{ kind: "reflection", length: 0.4 }])["-webkit-box-reflect"]), /^below 2px linear-gradient\(transparent 60%/);
  assert.match(String(effectStyle([{ kind: "bevel", depth: 2 }])["box-shadow"]), /inset 2px 2px 2px .*inset -2px -2px/);
});

test("effect: applies to its Thing's element, and can be switched off", async () => {
  const h = controlHarness(UiMemory, [{ id: "logo", components: [{ key: "effect", type: Effect, props: { effects: [{ kind: "sepia" }, { kind: "innerGlow" }] } }] }]);
  await h.t.program.whenIdle();
  let style = (await h.inspect("logo"))?.style ?? {};
  assert.equal(style.filter, "sepia(1)");
  assert.match(style["box-shadow"] ?? "", /^inset/);
  await h.call("logo", "effect", "toggle");
  style = (await h.inspect("logo"))?.style ?? {};
  assert.deepEqual([style.filter, style["box-shadow"]], [undefined, undefined]);
  await h.call("logo", "effect", "setEffects", { effects: [{ kind: "contrast", amount: 1.5 }] });
  await h.call("logo", "effect", "setEnabled", { enabled: true });
  assert.equal((await h.inspect("logo"))?.style.filter, "contrast(1.5)");
});
