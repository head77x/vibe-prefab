// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { AspectRatioFitter } from "./index.js";

const setup = (props: Record<string, unknown>) =>
  controlHarness(UiMemory, [
    { id: "frame", components: [{ key: "control", type: Control, props: { width: 400, height: 300 } }] },
    { id: "pic", components: [{ key: "control", type: Control, props: { parent: "frame", width: 120, height: 50 } }, { key: "fit", type: AspectRatioFitter, props }] },
  ]);

const bounds = async (h: ReturnType<typeof setup>) => {
  h.t.program.tick(1 / 60);
  await h.t.program.whenIdle();
  const l = (await h.inspect("pic"))?.layout;
  return [l?.left, l?.top, l?.width, l?.height];
};

test("aspect-ratio-fitter: width controls height and height controls width", async () => {
  assert.deepEqual(await bounds(setup({ aspectMode: "widthControlsHeight", aspectRatio: 2 })), [0, 0, 120, 60]);
  assert.deepEqual(await bounds(setup({ aspectMode: "heightControlsWidth", aspectRatio: 2 })), [0, 0, 100, 50]);
});

test("aspect-ratio-fitter: fits inside or covers its parent, centered, and follows the parent", async () => {
  assert.deepEqual(await bounds(setup({ aspectMode: "fitInParent", aspectRatio: 2 })), [0, 50, 400, 200]);
  assert.deepEqual(await bounds(setup({ aspectMode: "envelopeParent", aspectRatio: 2 })), [-100, 0, 600, 300]);
  const h = setup({ aspectMode: "fitInParent", aspectRatio: 1 });
  assert.deepEqual(await bounds(h), [50, 0, 300, 300]);
  await h.call("frame", "control", "setBounds", { width: 200, height: 400 });
  assert.deepEqual(await bounds(h), [0, 100, 200, 200]);
  await h.call("pic", "fit", "setProps", { aspectMode: "none" });
  await h.call("frame", "control", "setBounds", { width: 100, height: 100 });
  assert.deepEqual(await bounds(h), [0, 100, 200, 200]);
});
