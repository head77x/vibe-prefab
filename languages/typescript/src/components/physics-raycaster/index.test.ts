// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { PROBE } from "../../framework/testing.js";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { Camera } from "../camera/index.js";
import { Collider } from "../collider/index.js";
import { Control } from "../control/index.js";
import { PhysicsWorld } from "../physics-world/index.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { ShapeRenderer } from "../shape-renderer/index.js";
import { Transform } from "../transform/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { PhysicsRaycaster } from "./index.js";

/** Tells the probe which pointer events its Thing hears. */
class Heard extends Component {
  #log(what: string): void {
    this.send(PROBE, "heard", { thing: this.thingId, what });
  }
  onPointerEnter(): void {
    this.#log("enter");
  }
  onPointerExit(): void {
    this.#log("exit");
  }
  onPointerDown(): void {
    this.#log("down");
  }
  onPointerUp(): void {
    this.#log("up");
  }
  onPointerClick(): void {
    this.#log("click");
  }
}

const target = (id: string, x: number, extra: Record<string, unknown> = {}) => ({
  id,
  components: [
    { key: "transform", type: Transform, props: { x, y: 0, z: 0 } },
    { key: "collider", type: Collider, props: { shape: "box", size: [2, 2, 2], isStatic: true, ...extra } },
    { key: "renderer", type: ShapeRenderer, props: { shape: "box", size: [2, 2, 2] } },
    { key: "heard", type: Heard },
  ],
});

const setup = (mode: string, dimensions: number) =>
  controlHarness(UiMemory, [
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { keep: 2 } }] },
    { id: "physics", components: [{ key: "world", type: PhysicsWorld, props: { dimensions, gravity: [0, 0, 0] } }] },
    { id: "camera", components: [{ key: "camera", type: Camera, props: { kind: "perspective", fov: 50, position: [0, 0, 20], target: [0, 0, 0] } }] },
    { id: "view", components: [{ key: "control", type: Control, props: { width: 400, height: 400 } }] },
    { id: "rays", components: [{ key: "raycaster", type: PhysicsRaycaster, props: { mode } }] },
    target("left", -5, dimensions === 2 ? { shape: "box", size: [2, 2, 0] } : {}),
    target("right", 5, dimensions === 2 ? { shape: "box", size: [2, 2, 0] } : {}),
  ]);

/** px across the 400 px view for a world x at z = 0. */
const px = (x: number) => 200 + (x / (Math.tan((50 * Math.PI) / 360) * 20)) * 200;

for (const [mode, dimensions] of [["physics", 3], ["physics2d", 2], ["renderer", 3]] as const) {
  test(`physics-raycaster (${mode}): enter, exit, down, up, and click reach the Thing under the pointer`, async () => {
    const h = setup(mode, dimensions);
    for (let i = 0; i < 3; i++) h.t.program.tick(1 / 60);
    await h.t.program.whenIdle();
    await h.dispatch("view", "pointermove", { x: px(-5), y: 200 });
    await h.dispatch("view", "pointermove", { x: px(5), y: 200 });
    await h.dispatch("view", "pointerdown", { x: px(5), y: 200, button: 0 });
    await h.dispatch("view", "pointerup", { x: px(5), y: 200, button: 0 });
    await h.dispatch("view", "click", { x: px(5), y: 200, button: 0 });
    await h.dispatch("view", "pointermove", { x: 200, y: 200 });
    await h.dispatch("view", "pointerdown", { x: 200, y: 200 });
    await h.dispatch("view", "click", { x: px(-5), y: 200 });
    const log = (id: string) => h.handled("heard").filter((p) => p.thing === id).map((p) => p.what);
    assert.deepEqual(log("left"), ["enter", "exit"]);
    assert.deepEqual(log("right"), ["enter", "down", "up", "click", "exit"]);
    assert.deepEqual(h.t.errors, []);
  });
}
