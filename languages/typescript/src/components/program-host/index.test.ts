// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../../framework/component.js";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { Velocity } from "../velocity/index.js";
import { ProgramHost, type ProjectData } from "./index.js";

const types: Record<string, ComponentClass> = { transform: Transform, velocity: Velocity, "renderer-memory": RendererMemory };
const HOST = { thing: "host", component: "host" };

const project: ProjectData = {
  things: [
    { id: "ship", components: [{ key: "transform", type: "transform", props: { x: 1 } }, { key: "velocity", type: "velocity", props: { vx: 2 } }] },
    { id: "broken", components: [{ key: "x", type: "no-such-type" }] },
    { id: "off", enabled: false, components: [{ key: "transform", type: "transform" }] },
  ],
};

function setup(running = false) {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    {
      id: "host",
      components: [
        {
          key: "host",
          type: ProgramHost,
          props: {
            types,
            project,
            running,
            platform: [{ id: "screen", components: [{ key: "renderer", type: "renderer-memory", props: { frames, keep: 2 } }] }],
            onLog: { ...PROBE },
          },
        },
      ],
    },
  ]);
  const pose = async (name: string) => {
    await t.request(HOST, "request", { to: { thing: "ship", component: "transform" }, action: "getPose", reply: t.replyTo(name, "ctx") });
    return t.payloads(name).at(-1) as { x: number; context: string };
  };
  return { t, frames, pose };
}

test("program-host: builds the project's Things by type name, logs the ones it cannot build, and answers requests", async () => {
  const { t, pose } = setup();
  await t.program.whenIdle();
  t.program.tick(0.016);
  await t.request(HOST, "getState", { reply: t.replyTo("state") });
  assert.deepEqual(t.payloads("state")[0], { running: false, things: ["ship"], errors: 1 });
  assert.match(String(t.payloads("onLog")[0]?.message), /broken: unknown component type "no-such-type"/);
  const answer = await pose("p");
  assert.equal(answer.x, 1);
  assert.equal(answer.context, "ctx");
});

test("program-host: steps with dt 0 until play, pauses, and stop rebuilds from the project data", async () => {
  const { t, pose } = setup();
  await t.program.whenIdle();
  for (let i = 0; i < 10; i++) t.program.tick(0.1);
  assert.equal((await pose("a")).x, 1);
  await t.request(HOST, "play");
  for (let i = 0; i < 10; i++) t.program.tick(0.1);
  assert.ok(Math.abs((await pose("b")).x - 3) < 1e-9);
  await t.request(HOST, "pause");
  for (let i = 0; i < 10; i++) t.program.tick(0.1);
  assert.ok(Math.abs((await pose("c")).x - 3) < 1e-9);
  t.program.send(HOST, "post", { to: { thing: "ship", component: "transform" }, action: "setPosition", payload: { x: 9 } });
  await t.program.whenIdle();
  assert.equal((await pose("d")).x, 9);
  await t.request(HOST, "stop");
  t.program.tick(0.1);
  assert.equal((await pose("e")).x, 1);
  assert.equal((project.things[0]?.components[0]?.props as { x: number }).x, 1, "the project data itself never changes");
});

test("program-host: load replaces the project and keeps the platform Things; setCamera wins over the project's cameras", async () => {
  const { t, frames } = setup(true);
  await t.program.whenIdle();
  const camera = { kind: "perspective", fov: 40, position: [0, 5, 5], target: [0, 0, 0] };
  t.program.send(HOST, "setCamera", { camera });
  t.program.send(HOST, "load", { project: { things: [{ id: "other", components: [{ key: "transform", type: "transform" }] }] } });
  t.program.tick(0.1);
  t.program.tick(0.1);
  await t.request(HOST, "getState", { reply: t.replyTo("state") });
  assert.deepEqual(t.payloads("state")[0]?.things, ["other"]);
  assert.deepEqual(frames.at(-1)?.camera, camera);
  t.program.end();
});

test("program-host: string props naming an asset (asset:<name>) get the asset's data", async () => {
  const { t } = setup();
  const withAssets: ProjectData = {
    assets: { root: { kind: "file", data: "data:text/plain,Root" } },
    things: [
      { id: "a", components: [{ key: "transform", type: "transform", props: { parent: "asset:root" } }] },
      { id: "b", components: [{ key: "transform", type: "transform", props: { parent: "asset:missing" } }] },
    ],
  };
  t.program.send(HOST, "load", { project: withAssets });
  await t.program.whenIdle();
  t.program.tick(0.016);
  await t.program.whenIdle();
  for (const id of ["a", "b"]) await t.request(HOST, "request", { to: { thing: id, component: "transform" }, action: "getLocalPose", reply: t.replyTo("local") });
  assert.deepEqual(t.payloads("local").map((p) => (p as { parent: string }).parent), ["data:text/plain,Root", "asset:missing"]);
  assert.equal(withAssets.things[0]?.components[0]?.props?.parent, "asset:root", "the project keeps the name");
});
