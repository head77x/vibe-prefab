// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import type { SceneFrame } from "../../interfaces/renderer.js";
import { RendererMemory } from "../renderer-memory/index.js";
import { Transform } from "../transform/index.js";
import { ParticleSystem } from "./index.js";
import { AssetLibrary } from "../asset-library/index.js";

const setup = (props: Record<string, unknown>) => {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "fx", components: [{ key: "transform", type: Transform, props: { y: 1 } }, { key: "ps", type: ParticleSystem, props }] },
  ]);
  const run = async (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
  };
  const particles = () => frames.at(-1)?.objects.find((o) => o.id === "fx/ps")?.instances ?? [];
  return { t, run, particles, PS: { thing: "fx", component: "ps" } };
};

test("particle-system: emits at its rate, lives its lifetime, and draws as one instanced object", async () => {
  const s = setup({ emissionRate: 30, startLifetime: 1, randomness: 0, startSpeed: 2, gravityModifier: 1, startColor: "#ffff00", endColor: "#ff0000", startSize: 0.4, endSize: 0 });
  await s.run(2);
  const n = s.particles().length;
  assert.ok(n >= 28 && n <= 31, `about 30 living particles (${n})`);
  const colors = new Set(s.particles().map((p) => p.color));
  assert.ok(colors.size > 5, "colors change over lifetime");
  assert.ok(s.particles().every((p) => (p.scale as number) <= 0.4));
  await s.t.request(s.PS, "getState", { reply: s.t.replyTo("st") });
  assert.equal(s.t.payloads("st")[0]?.playing, true);
});

test("particle-system: bursts, stop, emit, floor bounce, non-looping end, and repeatable seeds", async () => {
  const s = setup({ emissionRate: 0, bursts: [{ time: 0, count: 50 }], looping: false, duration: 1, startLifetime: 1.5, randomness: 0.5, shape: "sphere", floorY: 0, gravityModifier: 1, onStopped: PROBE });
  await s.run(0.1);
  assert.equal(s.particles().length, 50);
  await s.run(1);
  assert.ok(s.particles().every((p) => p.position[1] >= -1e-9), "nothing falls through the floor");
  await s.run(1.5); // lifetimes reach 1.5 × (1 + randomness) = 2.25 s
  assert.equal(s.particles().length, 0);
  assert.equal(s.t.payloads("onStopped").length, 1);
  await s.t.request(s.PS, "emit", { count: 7 });
  await s.run(0.05);
  assert.equal(s.particles().length, 7);
  const a = setup({ seed: 42, emissionRate: 20 });
  const b = setup({ seed: 42, emissionRate: 20 });
  await a.run(0.5);
  await b.run(0.5);
  assert.deepEqual(a.particles(), b.particles());
  await a.t.request(a.PS, "stop", { clear: true });
  await a.run(0.1);
  assert.equal(a.particles().length, 0);
});

test("particle-system: an asset:<id> texture is drawn from the URL the asset library answers", async () => {
  const frames: SceneFrame[] = [];
  const t = createTestProgram([
    { id: "assets", components: [{ key: "assets", type: AssetLibrary, props: { manifest: { version: "1", baseURL: "https://cdn.example.test/game/", assets: [{ id: "star", url: "fx/star.png" }] } } }] },
    { id: "screen", components: [{ key: "renderer", type: RendererMemory, props: { frames, keep: 1 } }] },
    { id: "fx", components: [{ key: "transform", type: Transform }, { key: "ps", type: ParticleSystem, props: { particleShape: "plane", texture: "asset:star", emissionRate: 30 } }] },
  ]);
  for (let i = 0; i < 10; i++) t.program.tick(1 / 60);
  await t.program.whenIdle();
  assert.equal(frames.at(-1)?.objects.find((o) => o.id === "fx/ps")?.texture, "https://cdn.example.test/game/fx/star.png");
});
