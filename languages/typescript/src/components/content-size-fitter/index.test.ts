// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { Control } from "../control/index.js";
import { Label } from "../label/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { ContentSizeFitter } from "./index.js";

test("content-size-fitter: follows the text it holds in the fitted directions only", async () => {
  const h = controlHarness(UiMemory, [
    { id: "tip", components: [{ key: "control", type: Control, props: { width: 30, height: 40 } }, { key: "label", type: Label, props: { caption: "Hello" } }, { key: "fit", type: ContentSizeFitter, props: { verticalFit: "unconstrained", padding: 4 } }] },
  ]);
  h.t.program.tick(1 / 60);
  await h.t.program.whenIdle();
  const first = (await h.inspect("tip"))?.layout;
  assert.deepEqual([first?.width, first?.height], [5 * 7 + 8 + 8, 40]);
  await h.call("tip", "label", "setCaption", { caption: "Hello, world" });
  h.t.program.tick(1 / 60);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("tip"))?.layout.width, 12 * 7 + 8 + 8);
});

test("content-size-fitter: grows around child controls, within min and max, and only on fit when auto is off", async () => {
  const h = controlHarness(UiMemory, [
    { id: "box", components: [{ key: "control", type: Control, props: { width: 10, height: 10 } }, { key: "fit", type: ContentSizeFitter, props: { auto: false, maxWidth: 150, minHeight: 80 } }] },
    { id: "kid", components: [{ key: "control", type: Control, props: { parent: "box", left: 20, top: 10, width: 200, height: 30 } }] },
  ]);
  h.t.program.tick(1 / 60);
  await h.t.program.whenIdle();
  let b = (await h.inspect("box"))?.layout;
  assert.deepEqual([b?.width, b?.height], [150, 80]);
  await h.call("kid", "control", "setBounds", { height: 100 });
  h.t.program.tick(1 / 60);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("box"))?.layout.height, 80);
  await h.call("box", "fit", "fit");
  b = (await h.inspect("box"))?.layout;
  assert.equal(b?.height, 110);
});
