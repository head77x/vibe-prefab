// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Camera } from "../camera/index.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { CameraRig } from "./index.js";

const setup = (rigs: Record<string, Record<string, unknown>>) => {
  const frames: { camera: { position: number[]; target: number[] } }[] = [];
  const t = createTestProgram([
    { id: "ui", components: [{ key: "ui", type: UiMemory }] },
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames } }] },
    { id: "camera", components: [{ key: "camera", type: Camera }] },
    { id: "car", components: [{ key: "transform", type: Transform, props: { x: 10, y: 0, z: 0 } }] },
    { id: "rigs", components: Object.entries(rigs).map(([key, props]) => ({ key, type: CameraRig, props })) },
  ]);
  const run = async (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
  };
  return { t, frames, run, cam: () => (frames.at(-1) as { camera: { position: number[]; target: number[] } }).camera };
};
const near = (a: number[], b: number[], e = 1e-3) => a.every((v, i) => Math.abs(v - (b[i] as number)) < e);
const CAR = { thing: "car", component: "transform" };

test("camera-rig: follow keeps its offset behind the target, eases after it, and turns with it", async () => {
  const g = setup({ follow: { target: CAR, offset: [0, 3, 8], lookOffset: [0, 1, 0], damping: 0.3 } });
  await g.run(0.2);
  assert.ok(near(g.cam().position, [10, 3, 8]) && near(g.cam().target, [10, 1, 0]), "snaps at first");
  g.t.program.send(CAR, "setPosition", { x: 20 });
  await g.run(1 / 60);
  await g.run(1 / 60);
  const mid = g.cam().position[0] as number;
  assert.ok(mid > 10 && mid < 19, `eases (${mid})`);
  await g.run(2);
  assert.ok(near(g.cam().position, [20, 3, 8], 0.01));
  g.t.program.send({ thing: "rigs", component: "follow" }, "setProps", { rotateWithTarget: true, damping: 0 });
  g.t.program.send(CAR, "setRotation", { ry: Math.PI / 2 });
  await g.run(0.1);
  assert.ok(near(g.cam().position, [28, 3, 0], 0.01), `${g.cam().position}`);
});

test("camera-rig: orbit circles the center, turns by itself, by drag and wheel, and rigs take turns", async () => {
  const g = setup({ orbit: { mode: "orbit", center: [0, 0, 0], lookOffset: [0, 0, 0], yaw: 0, pitch: 0, distance: 10, damping: 0, view: "view" }, follow: { target: CAR, active: false, damping: 0 } });
  await g.run(0.1);
  assert.ok(near(g.cam().position, [0, 0, 10]));
  const ui = { thing: "ui", component: "ui" };
  await g.t.request(ui, "dispatch", { id: "view", event: "pointerdown", x: 100, y: 100 });
  await g.t.request(ui, "dispatch", { id: "view", event: "pointermove", x: -200, y: 100 });
  await g.t.request(ui, "dispatch", { id: "view", event: "pointerup", x: -200, y: 100 });
  await g.t.request(ui, "dispatch", { id: "view", event: "wheel", deltaY: -100 });
  await g.run(0.1);
  assert.ok(near(g.cam().position, [9, 0, 0], 0.01), `yaw 90, zoomed to 9: ${g.cam().position}`);
  await g.t.request({ thing: "rigs", component: "orbit" }, "setProps", { autoRotate: 90 });
  await g.run(1);
  assert.ok(near(g.cam().position, [0, 0, -9], 0.4), `${g.cam().position}`);
  g.t.program.send({ thing: "rigs", component: "orbit" }, "setActive", { active: false });
  g.t.program.send({ thing: "rigs", component: "follow" }, "setActive", { active: true });
  await g.run(0.1);
  assert.ok(near(g.cam().position, [10, 3, 8]));
  await g.t.request({ thing: "rigs", component: "orbit" }, "getState", { reply: g.t.replyTo("s") });
  assert.equal((g.t.payloads("s")[0] as { active: boolean }).active, false);
  assert.deepEqual(g.t.errors, []);
});
