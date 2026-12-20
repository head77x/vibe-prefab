// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { Constraint } from "./index.js";

test("constraint: position, rotation, parent, and look-at (2D and 3D)", async () => {
  const t = createTestProgram([
    { id: "a", components: [{ key: "transform", type: Transform, props: { x: 2, y: 0, rz: 1 } }] },
    { id: "b", components: [{ key: "transform", type: Transform, props: { x: 4, y: 4, rz: 0.5 } }] },
    { id: "mid", components: [{ key: "transform", type: Transform }, { key: "c", type: Constraint, props: { kind: "position", sources: [{ thing: "a" }, { thing: "b", weight: 3 }], offset: [0, 1, 0] } }] },
    { id: "copy", components: [{ key: "transform", type: Transform }, { key: "c", type: Constraint, props: { kind: "rotation", sources: [{ thing: "a" }], weight: 0.5 } }] },
    { id: "child", components: [{ key: "transform", type: Transform }, { key: "c", type: Constraint, props: { kind: "parent", sources: [{ thing: "a" }], offset: [1, 0, 0] } }] },
    { id: "eye2d", components: [{ key: "transform", type: Transform }, { key: "c", type: Constraint, props: { kind: "lookAt", plane: "2d", sources: [{ thing: "b" }] } }] },
    { id: "eye3d", components: [{ key: "transform", type: Transform, props: { x: 4, y: 0, z: -4 } }, { key: "c", type: Constraint, props: { kind: "lookAt", sources: [{ thing: "b" }], axes: [true, true, false] } }] },
  ]);
  t.program.tick(1 / 60);
  await t.program.whenIdle();
  const pose = async (id: string) => {
    await t.request({ thing: id, component: "transform" }, "getPose", { reply: t.replyTo(id) });
    return t.payloads(id).at(-1) as { x: number; y: number; z: number; rx: number; ry: number; rz: number };
  };
  const mid = await pose("mid");
  assert.deepEqual([mid.x, mid.y], [3.5, 4]);
  assert.equal((await pose("copy")).rz, 0.5);
  const child = await pose("child");
  assert.ok(Math.abs(child.x - (2 + Math.cos(1))) < 1e-9 && Math.abs(child.y - Math.sin(1)) < 1e-9 && child.rz === 1);
  assert.ok(Math.abs((await pose("eye2d")).rz - Math.PI / 4) < 1e-9);
  const eye = await pose("eye3d");
  assert.ok(Math.abs(eye.ry) < 1e-9, "faces +z toward the target straight ahead");
  assert.ok(Math.abs(eye.rx + Math.atan2(4, 4)) < 1e-9, "tilts up toward it");
});
