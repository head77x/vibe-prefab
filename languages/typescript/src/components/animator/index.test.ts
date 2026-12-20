// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { Transform } from "../transform/index.js";
import { Animator, sampleTrack } from "./index.js";

const clips = {
  idle: { duration: 1, loop: true, tracks: [{ action: "setRotation", property: "rz", keys: [[0, 0], [1, 0]] as [number, number][] }] },
  walk: { duration: 1, loop: true, tracks: [{ action: "setRotation", property: "rz", keys: [[0, 1], [0.5, -1], [1, 1]] as [number, number][] }], events: [{ time: 0.5, target: PROBE, action: "footstep" }] },
  run: { duration: 0.5, loop: true, tracks: [{ action: "setRotation", property: "rz", keys: [[0, 3], [0.5, 3]] as [number, number][] }] },
  jump: { duration: 0.4, tracks: [{ action: "setPosition", property: "y", keys: [[0, 0], [0.2, 2], [0.4, 0]] as [number, number][] }, { action: "setRotation", property: "rz", keys: [[0, 0], [0.4, 0]] as [number, number][] }] },
};

const setup = () => {
  const t = createTestProgram([
    {
      id: "hero",
      components: [
        { key: "transform", type: Transform },
        {
          key: "animator",
          type: Animator,
          props: {
            clips,
            states: [{ name: "idle", motion: "idle" }, { name: "move", motion: { blend: "speed", clips: [{ threshold: 0, clip: "idle" }, { threshold: 1, clip: "walk" }, { threshold: 2, clip: "run" }] } }, { name: "jump", motion: "jump" }],
            transitions: [
              { from: "idle", to: "move", conditions: [{ parameter: "speed", mode: "greater", threshold: 0.1 }] },
              { from: "move", to: "idle", conditions: [{ parameter: "speed", mode: "less", threshold: 0.1 }], duration: 0.2 },
              { from: "Any", to: "jump", conditions: [{ parameter: "jump", mode: "if" }] },
              { from: "jump", to: "idle", hasExitTime: true, exitTime: 1 },
            ],
            parameters: { speed: 0, jump: false },
            onStateEnter: PROBE,
          },
        },
      ],
    },
  ]);
  const A = { thing: "hero", component: "animator" };
  const pose = async () => {
    await t.request({ thing: "hero", component: "transform" }, "getPose", { reply: t.replyTo("p") });
    return t.payloads("p").at(-1) as { y: number; rz: number };
  };
  const run = async (s: number) => {
    for (let i = 0; i < Math.round(s * 60); i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
  };
  return { t, A, pose, run };
};

test("animator: tracks interpolate numbers and colors, or step", () => {
  assert.equal(sampleTrack({ action: "a", property: "x", keys: [[0, 0], [2, 10]] }, 0.5), 2.5);
  assert.equal(sampleTrack({ action: "a", property: "x", keys: [[0, 0], [2, 10]] }, 5), 10);
  assert.equal(sampleTrack({ action: "a", property: "c", keys: [[0, "#000000"], [1, "#ffffff"]] }, 0.5), "#808080");
  assert.equal(sampleTrack({ action: "a", property: "f", keys: [[0, 0], [1, 5]], interpolation: "step" }, 0.9), 0);
});

test("animator: parameters drive transitions, the blend tree mixes clips, events fire", async () => {
  const s = setup();
  await s.run(0.5);
  assert.equal((await s.pose()).rz, 0);
  await s.t.request(s.A, "setFloat", { name: "speed", value: 1 });
  await s.run(0.25);
  assert.ok(Math.abs((await s.pose()).rz) < 0.2, `walking: mid-swing at a quarter cycle (${(await s.pose()).rz})`);
  await s.run(0.5);
  assert.ok(s.t.payloads("footstep").length >= 1, "the walk's footstep event fired");
  await s.t.request(s.A, "setFloat", { name: "speed", value: 2 });
  await s.run(0.1);
  assert.equal((await s.pose()).rz, 3, "the blend tree plays the run clip at speed 2");
  await s.t.request(s.A, "setFloat", { name: "speed", value: 1.5 });
  await s.run(0.02);
  const rz = (await s.pose()).rz;
  assert.ok(rz > 1 && rz < 3, `between walk and run at 1.5 (${rz})`);
  await s.t.request(s.A, "getState", { reply: s.t.replyTo("st") });
  assert.equal(s.t.payloads("st")[0]?.state, "move");
});

test("animator: triggers jump from any state, exit time returns, cross-fades blend", async () => {
  const s = setup();
  await s.run(0.1);
  await s.t.request(s.A, "setTrigger", { name: "jump" });
  await s.run(0.2);
  assert.ok((await s.pose()).y > 1.5, "jumping");
  await s.run(0.4);
  assert.ok(Math.abs((await s.pose()).y) < 1e-9);
  assert.deepEqual(s.t.payloads("onStateEnter").map((p) => p.state), ["idle", "jump", "idle"]);
  await s.t.request(s.A, "setFloat", { name: "speed", value: 2 });
  await s.run(0.2);
  assert.equal((await s.pose()).rz, 3);
  await s.t.request(s.A, "crossFade", { state: "jump", duration: 0.2 });
  await s.run(0.1);
  const mid = (await s.pose()).rz;
  assert.ok(mid > 0.5 && mid < 2.5, `cross-fading from run to jump (${mid})`);
  await s.run(0.15);
  assert.equal((await s.pose()).rz, 0);
  await s.t.request(s.A, "play", { state: "jump", normalizedTime: 0.5 });
  assert.equal((await s.pose()).y, 2);
});
