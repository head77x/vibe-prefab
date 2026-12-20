// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { ParticleSystem } from "../particle-system/index.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { WindZone } from "./index.js";

test("wind-zone: directional wind blows along its direction, spherical wind outward and fading, both pulse", async () => {
  const t = createTestProgram([
    { id: "breeze", components: [{ key: "transform", type: Transform }, { key: "wind", type: WindZone, props: { direction: [0, 0, 2], main: 2, turbulence: 0, pulseMagnitude: 0 } }] },
    { id: "blast", components: [{ key: "transform", type: Transform, props: { x: 10 } }, { key: "wind", type: WindZone, props: { mode: "spherical", radius: 10, main: 4, turbulence: 0, pulseMagnitude: 0 } }] },
    { id: "gusty", components: [{ key: "transform", type: Transform }, { key: "wind", type: WindZone, props: { main: 1, turbulence: 0.5, pulseMagnitude: 0.5, pulseFrequency: 1 } }] },
  ]);
  t.program.tick(0.25);
  await t.program.whenIdle();
  const wind = async (thing: string, position: number[]) => {
    await t.request({ thing, component: "wind" }, "getWind", { position, reply: t.replyTo(`w-${thing}`) });
    return t.payloads(`w-${thing}`).at(-1) as { force: number[]; strength: number };
  };
  assert.deepEqual((await wind("breeze", [5, 5, 5])).force, [0, 0, 2]);
  const near = await wind("blast", [5, 0, 0]);
  assert.deepEqual(near.force.map((v) => Math.round(v * 1000) / 1000), [-2, 0, 0], "half way out, blowing away from the center");
  assert.equal((await wind("blast", [30, 0, 0])).strength, 0);
  const strengths = new Set<number>();
  for (let i = 0; i < 6; i++) {
    t.program.tick(0.2);
    await t.program.whenIdle();
    strengths.add(Math.round((await wind("gusty", [0, 0, 0])).strength * 100));
  }
  assert.ok(strengths.size >= 4, "gusts and pulses vary the strength");
});

test("wind-zone: particle systems with External Forces drift downwind", async () => {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "wind", components: [{ key: "transform", type: Transform }, { key: "wind", type: WindZone, props: { main: 6, turbulence: 0, pulseMagnitude: 0 } }] },
    { id: "smoke", components: [{ key: "transform", type: Transform }, { key: "ps", type: ParticleSystem, props: { emissionRate: 30, startSpeed: 1, angle: 0, startLifetime: 3, randomness: 0, windZones: [{ thing: "wind", component: "wind" }] } }] },
    { id: "calm", components: [{ key: "transform", type: Transform, props: { z: 5 } }, { key: "ps", type: ParticleSystem, props: { emissionRate: 30, startSpeed: 1, angle: 0, startLifetime: 3, randomness: 0 } }] },
  ]);
  for (let i = 0; i < 90; i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
  const xs = (id: string) => (frames.at(-1)?.objects.find((o) => o.id === id)?.instances ?? []).map((p) => p.position[0]);
  assert.ok(Math.max(...xs("smoke/ps")) > 3, `blown along +x (${Math.max(...xs("smoke/ps"))})`);
  assert.ok(Math.max(...xs("calm/ps").map(Math.abs)) < 0.2, "no wind, no drift");
});
