// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { PaintBox } from "./index.js";

class Painter extends Component {
  onPaint(): void {
    this.send({ thing: "pb", component: "paint" }, "draw", { commands: [{ op: "fillRect", x: 0, y: 0, width: 10, height: 10, color: "red" }] });
  }
}

test("paint-box: asks for painting at start and on invalidate; reports pointer positions", async () => {
  const h = controlHarness(UiMemory, [
    { id: "painter", components: [{ key: "painter", type: Painter }] },
    { id: "pb", components: [{ key: "paint", type: PaintBox, props: { color: "#eee", onPaint: { thing: "painter", component: "painter" }, onMouseDown: PROBE_HANDLER } }] },
  ]);
  await h.t.program.whenIdle();
  let el = await h.inspect("pb");
  assert.equal(el?.tag, "canvas");
  assert.deepEqual(el?.drawn.map((c) => (c as { op: string }).op), ["clear", "fillRect"]);
  await h.call("pb", "paint", "invalidate");
  el = await h.inspect("pb");
  assert.equal(el?.drawn.length, 2);
  await h.dispatch("pb", "pointerdown", { x: 5, y: 7, button: 0 });
  assert.deepEqual(h.handled("onMouseDown"), [{ sender: "pb", x: 5, y: 7, button: 0, shift: false, ctrl: false, alt: false }]);
});
