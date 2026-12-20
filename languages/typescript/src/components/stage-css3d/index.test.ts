// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { autoLayout, LAYOUTS, normalizePose } from "../../interfaces/stage.js";
import { runStageConformance } from "../../interfaces/stage.testkit.js";
import { StageCss3d } from "./index.js";

// Without a DOM the stage keeps state only; the browser behavior is covered by the site builder's smoke test.
runStageConformance("stage-css3d", StageCss3d, () => ({}));

test("autoLayout gives one pose per panel for every layout, spaced apart", () => {
  for (const kind of LAYOUTS) {
    const poses = autoLayout(5, kind, 1000);
    assert.equal(poses.length, 5);
    for (const pose of poses) normalizePose(pose);
    for (let i = 1; i < poses.length; i++) {
      const [a, b] = [poses[i - 1], poses[i]] as [typeof poses[0], typeof poses[0]];
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 500, `${kind}: panels ${i - 1} and ${i} are apart`);
    }
  }
  assert.deepEqual(autoLayout(2, "line", 100), [
    { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 },
    { x: 100, y: 0, z: 0, yaw: 0, pitch: 0 },
  ]);
  assert.deepEqual(autoLayout(0), []);
});

test("arc panels face the middle: the centre panel faces forward, the outer ones turn inward", () => {
  const [left, middle, right] = autoLayout(3, "arc") as unknown as [{ yaw: number; x: number }, { yaw: number; x: number }, { yaw: number; x: number }];
  assert.equal(middle.yaw, 0);
  assert.ok(left.x < 0 && left.yaw > 0);
  assert.ok(right.x > 0 && right.yaw < 0);
});
