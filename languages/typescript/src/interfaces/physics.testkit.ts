// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component, type ComponentClass } from "../framework/component.js";
import { createTestProgram, PROBE } from "../framework/testing.js";

const W = { thing: "physics", component: "world" };
const collider = (id: string, extra: Record<string, unknown>) => ({ id, body: id, thing: id, layer: "default", isTrigger: false, offset: [0, 0, 0], friction: 0.4, bounciness: 0, position: [0, 0, 0], rotation: 0, shape: "circle", radius: 0.5, size: [1, 1, 1], height: 2, points: [], ...extra });
const body = (id: string, position: number[], extra: Record<string, unknown> = {}) => ({ id, type: "dynamic", mass: 1, drag: 0, angularDrag: 0, gravityScale: 1, freezeRotation: true, freeze: [false, false, false], position, rotation: 0, velocity: [0, 0, 0], angularVelocity: 0, ...extra });

/** Records what the world tells it. */
class Listener extends Component {
  onBodyState(p: Record<string, unknown>): void {
    this.send(PROBE, "state", { me: this.thingId, ...p });
  }
  onContact(p: Record<string, unknown>): void {
    this.send(PROBE, "contact", { me: this.thingId, ...p });
  }
}

/** Shared conformance tests for the physics interface (2D world). */
export function runPhysicsConformance(name: string, type: ComponentClass, props: Record<string, unknown> = {}): void {
  const setup = () => {
    const t = createTestProgram([
      { id: "physics", components: [{ key: "world", type, props: { dimensions: 2, ...props } }] },
      { id: "ball", components: [{ key: "l", type: Listener }] },
      { id: "floor", components: [{ key: "l", type: Listener }] },
      { id: "zone", components: [{ key: "l", type: Listener }] },
    ]);
    const to = (thing: string) => ({ thing, component: "l" });
    return { t, to };
  };

  test(`${name}: a body falls onto a fixed collider and reports its state and the contact`, async () => {
    const { t, to } = setup();
    t.program.send(W, "setCollider", { collider: collider("floor", { body: "", shape: "box", size: [10, 1, 1], position: [0, -0.5, 0] }), to: to("floor") });
    t.program.send(W, "setCollider", { collider: collider("ball", {}), to: to("ball") });
    t.program.send(W, "setBody", { body: body("ball", [0, 2, 0]), to: to("ball") });
    for (let i = 0; i < 120; i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
    const last = t.payloads("state").at(-1) as { position: number[] };
    assert.ok(Math.abs((last.position[1] as number) - 0.5) < 0.05, `rests at ${last.position[1]}`);
    const contacts = t.payloads("contact") as { me: string; kind: string; other: string; normal: number[] }[];
    const enter = contacts.find((c) => c.me === "ball" && c.kind === "enter");
    assert.equal(enter?.other, "floor");
    assert.ok((enter?.normal[1] as number) < -0.9, "the ball's contact normal points into the floor");
    assert.ok(contacts.some((c) => c.me === "floor" && c.other === "ball"));
  });

  test(`${name}: triggers report enter and exit without pushing`, async () => {
    const { t, to } = setup();
    t.program.send(W, "setGravity", { gravity: [0, 0, 0] });
    t.program.send(W, "setCollider", { collider: collider("zone", { body: "", isTrigger: true, shape: "box", size: [1, 1, 1], position: [2, 0, 0] }), to: to("zone") });
    t.program.send(W, "setCollider", { collider: collider("ball", { radius: 0.2 }), to: to("ball") });
    t.program.send(W, "setBody", { body: body("ball", [0, 0, 0], { velocity: [4, 0, 0] }), to: to("ball") });
    for (let i = 0; i < 90; i++) t.program.tick(1 / 60);
    await t.program.whenIdle();
    const kinds = (t.payloads("contact") as { me: string; kind: string; trigger: boolean }[]).filter((c) => c.me === "ball").map((c) => `${c.kind}:${c.trigger}`);
    assert.equal(kinds[0], "enter:true");
    assert.equal(kinds.at(-1), "exit:true");
    const last = t.payloads("state").at(-1) as { velocity: number[] };
    assert.ok(Math.abs((last.velocity[0] as number) - 4) < 1e-6, "the trigger did not slow the ball");
  });

  test(`${name}: raycast, overlap, and getBody answer by reply`, async () => {
    const { t, to } = setup();
    t.program.send(W, "setCollider", { collider: collider("floor", { body: "", shape: "box", size: [10, 1, 1], position: [0, -0.5, 0] }), to: to("floor") });
    await t.request(W, "raycast", { origin: [0, 5, 0], direction: [0, -1, 0], maxDistance: 10, reply: t.replyTo("ray") });
    const ray = t.payloads("ray")[0] as { hit: boolean; thing: string; distance: number };
    assert.deepEqual([ray.hit, ray.thing], [true, "floor"]);
    assert.ok(Math.abs(ray.distance - 5) < 1e-3);
    await t.request(W, "raycast", { origin: [0, 5, 0], direction: [0, 1, 0], reply: t.replyTo("miss") });
    assert.equal(t.payloads("miss")[0]?.hit, false);
    await t.request(W, "overlap", { center: [3, 0.2, 0], radius: 0.5, reply: t.replyTo("overlap") });
    assert.deepEqual(t.payloads("overlap")[0], { things: ["floor"] });
    await t.request(W, "getBody", { id: "nobody", reply: t.replyTo("none") });
    assert.equal(typeof t.payloads("none")[0]?.error, "string");
  });
}
