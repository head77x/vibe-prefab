// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Random } from "../random/index.js";
import { Transform } from "../transform/index.js";
import { Spawner } from "./index.js";

function run(seed: number, seconds: number, props: Record<string, unknown> = {}) {
  const t = createTestProgram([
    {
      id: "director",
      components: [
        { key: "random", type: Random, props: { seed } },
        { key: "spawner", type: Spawner, props: { choices: [{ prefab: "rock", weight: 1 }, { prefab: "gem", weight: 0, grow: 1 }], xMin: -4, xMax: 4, y: 9, firstDelay: 0.2, ...props } },
      ],
    },
  ]);
  for (const name of ["rock", "gem"]) t.program.registerPrefab(name, { components: [{ key: "transform", type: Transform }] });
  for (let i = 0; i < seconds * 60; i++) t.program.tick(1 / 60);
  return t;
}

test("spawns along the line, more often and with growing weights as difficulty rises; repeatable by seed", async () => {
  const t = run(7, 60, { rampTime: 30 });
  const ids = t.program.thingIds().filter((id) => id !== "probe" && id !== "director");
  assert.ok(ids.length > 50, `${ids.length} spawned`);
  assert.ok(ids.some((id) => id.startsWith("gem")), "a weight of 0 grows with difficulty");
  assert.ok(!ids.slice(0, 5).some((id) => id.startsWith("gem")), "no gems at the start");
  await t.request({ thing: ids[0] as string, component: "transform" }, "getPose", { reply: t.replyTo("pose") });
  const pose = t.payloads("pose")[0] as { x: number; y: number };
  assert.ok(pose.x >= -4 && pose.x <= 4 && pose.y === 9);
  assert.deepEqual(run(7, 60, { rampTime: 30 }).program.thingIds(), t.program.thingIds());
});

test("setEnabled stops spawning; restart begins again from difficulty 0", async () => {
  const t = run(1, 1);
  const before = t.program.thingIds().length;
  await t.request({ thing: "director", component: "spawner" }, "setEnabled", { enabled: false });
  for (let i = 0; i < 120; i++) t.program.tick(1 / 60);
  assert.equal(t.program.thingIds().length, before);
  await t.request({ thing: "director", component: "spawner" }, "restart");
  await t.request({ thing: "director", component: "spawner" }, "setEnabled", { enabled: true });
  for (let i = 0; i < 120; i++) t.program.tick(1 / 60);
  assert.ok(t.program.thingIds().length > before);
});
