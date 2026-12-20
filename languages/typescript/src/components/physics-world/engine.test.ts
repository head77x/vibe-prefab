// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { type BodyDef, type ColliderDef, PhysicsEngine, type V } from "./engine.js";

const body = (id: string, position: V, extra: Partial<BodyDef> = {}): BodyDef => ({
  id,
  type: "dynamic",
  mass: 1,
  drag: 0,
  angularDrag: 0.05,
  gravityScale: 1,
  freezeRotation: false,
  freeze: [false, false, false],
  position,
  rotation: 0,
  velocity: [0, 0, 0],
  angularVelocity: 0,
  ...extra,
});
const collider = (id: string, shape: Partial<ColliderDef> & { shape: ColliderDef["shape"] }, extra: Partial<ColliderDef> = {}): ColliderDef =>
  ({ id, body: id, thing: id, layer: "default", isTrigger: false, offset: [0, 0, 0], friction: 0.4, bounciness: 0, position: [0, 0, 0], rotation: 0, radius: 0.5, size: [1, 1, 1], height: 2, points: [], ...shape, ...extra }) as unknown as ColliderDef;
const ground = (e: PhysicsEngine, y = 0) => e.setCollider(collider("ground", { shape: "box", size: [40, 1, 40] }, { body: "", position: [0, y - 0.5, 0] }));
const run = (e: PhysicsEngine, seconds: number) => {
  const events = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) events.push(...e.step(1 / 60).events);
  return events;
};
const y = (e: PhysicsEngine, id: string) => e.state(id)?.position[1] as number;

test("engine 2D: a circle falls and rests on the ground", () => {
  const e = new PhysicsEngine();
  ground(e);
  e.setCollider(collider("ball", { shape: "circle", radius: 0.5 }));
  e.setBody(body("ball", [0, 5, 0]));
  run(e, 3);
  assert.ok(Math.abs(y(e, "ball") - 0.5) < 0.03, `rests at ${y(e, "ball")}`);
  assert.ok(Math.abs(e.state("ball")?.velocity[1] as number) < 0.05);
});

test("engine 2D: boxes stack without sinking; bounciness bounces; friction stops sliding", () => {
  const e = new PhysicsEngine();
  ground(e);
  for (let i = 0; i < 3; i++) {
    e.setCollider(collider(`b${i}`, { shape: "box", size: [1, 1, 1] }));
    e.setBody(body(`b${i}`, [0, 0.5 + i * 1.05, 0]));
  }
  run(e, 3);
  [0.5, 1.5, 2.5].forEach((want, i) => assert.ok(Math.abs(y(e, `b${i}`) - want) < 0.06, `box ${i} at ${y(e, `b${i}`)}`));
  assert.ok(Math.abs(e.state("b2")?.position[0] as number) < 0.05, "the stack stays upright");

  const bouncy = new PhysicsEngine();
  ground(bouncy);
  bouncy.setCollider(collider("ball", { shape: "circle" }, { bounciness: 0.8 }));
  bouncy.setBody(body("ball", [0, 4, 0]));
  let top = 0;
  let falling = false;
  for (let i = 0; i < 180; i++) {
    bouncy.step(1 / 60);
    const v = bouncy.state("ball")?.velocity[1] as number;
    if (v < -1) falling = true;
    if (falling && v > 0) top = Math.max(top, y(bouncy, "ball"));
  }
  assert.ok(top > 1.5, `bounced back up to ${top}`);

  const slide = new PhysicsEngine();
  ground(slide);
  slide.setCollider(collider("crate", { shape: "box", size: [1, 1, 1] }, { friction: 0.6 }));
  slide.setBody(body("crate", [0, 0.5, 0], { velocity: [6, 0, 0], freezeRotation: true }));
  run(slide, 3);
  const x = slide.state("crate")?.position[0] as number;
  assert.ok(Math.abs(slide.state("crate")?.velocity[0] as number) < 0.01 && x > 1 && x < 6, `slid to ${x} and stopped`);
});

test("engine 2D: polygons and capsules land; a tilted box topples and turns", () => {
  const e = new PhysicsEngine();
  ground(e);
  e.setCollider(collider("tri", { shape: "polygon", points: [[-1, 0], [1, 0], [0, 1.5]] }));
  e.setBody(body("tri", [0, 3, 0]));
  e.setCollider(collider("cap", { shape: "capsule", radius: 0.3, height: 2 }));
  e.setBody(body("cap", [4, 3, 0], { freezeRotation: true }));
  e.setCollider(collider("tilt", { shape: "box", size: [1, 1, 1] }));
  e.setBody(body("tilt", [-4, 0.9, 0], { rotation: 0.6 }));
  run(e, 4);
  assert.ok(Math.abs(y(e, "tri") - 0) < 0.06, `triangle at ${y(e, "tri")}`);
  assert.ok(Math.abs(y(e, "cap") - 1) < 0.06, `capsule at ${y(e, "cap")}`);
  const r = e.state("tilt")?.rotation as number;
  const quarter = Math.abs(r / (Math.PI / 2) - Math.round(r / (Math.PI / 2)));
  assert.ok(quarter < 0.06, `the tilted box settles flat (rotation ${r})`);
});

test("engine: triggers and layers; contact events enter, stay, exit", () => {
  const e = new PhysicsEngine();
  e.gravity = [0, 0, 0];
  e.pairs = [["player", "coin"]];
  e.setCollider(collider("coin", { shape: "circle", radius: 0.5 }, { body: "", position: [3, 0, 0], isTrigger: true, layer: "coin" }));
  e.setCollider(collider("wall", { shape: "box", size: [1, 4, 1] }, { body: "", position: [1.5, 0, 0], layer: "wall" }));
  e.setCollider(collider("hero", { shape: "circle", radius: 0.5 }, { layer: "player" }));
  e.setBody(body("hero", [0, 0, 0], { velocity: [3, 0, 0] }));
  const events = run(e, 2);
  const kinds = events.filter((x) => x.trigger).map((x) => x.kind);
  assert.deepEqual([kinds[0], kinds.includes("stay"), kinds.at(-1)], ["enter", true, "exit"]);
  assert.ok(!events.some((x) => x.a.id === "wall" || x.b.id === "wall"), "the wall's layer does not meet the player");
});

test("engine: raycasts and overlaps", () => {
  const e = new PhysicsEngine();
  ground(e);
  e.setCollider(collider("ball", { shape: "circle", radius: 1 }, { body: "", position: [5, 2, 0] }));
  const hits = e.raycast([0, 2, 0], [1, 0, 0], 20);
  assert.equal(hits[0]?.collider.id, "ball");
  assert.ok(Math.abs((hits[0]?.distance as number) - 4) < 1e-3);
  assert.ok(Math.abs((hits[0]?.normal[0] as number) + 1) < 1e-2);
  const down = e.raycast([5, 10, 0], [0, -1, 0], 20);
  assert.ok(Math.abs((down[0]?.distance as number) - 7) < 1e-3, "hits the ball's top first");
  assert.deepEqual(e.raycast([0, 2, 0], [-1, 0, 0], 3), []);
  assert.deepEqual(e.overlap([5, 0.5, 0], 0.6).map((c) => c.id).sort(), ["ball", "ground"]);
});

test("engine: distance (pendulum), hinge, spring, fixed joints, and breaking", () => {
  const e = new PhysicsEngine();
  e.setCollider(collider("bob", { shape: "circle", radius: 0.2 }));
  e.setBody(body("bob", [2, 0, 0]));
  e.setJoint({ id: "rope", kind: "distance", a: "bob", b: "", anchor: [0, 0, 0], connectedAnchor: [0, 0, 0], distance: -1, maxDistanceOnly: false, frequency: 0, dampingRatio: 0, breakForce: 0 });
  let maxError = 0;
  for (let i = 0; i < 180; i++) {
    e.step(1 / 60);
    const p = e.state("bob")?.position as V;
    maxError = Math.max(maxError, Math.abs(Math.hypot(p[0], p[1]) - 2));
  }
  assert.ok(maxError < 0.05, `the pendulum keeps its length (error ${maxError})`);

  const s = new PhysicsEngine();
  s.gravity = [0, 0, 0];
  s.setCollider(collider("mass", { shape: "circle", radius: 0.2 }));
  s.setBody(body("mass", [3, 0, 0]));
  s.setJoint({ id: "spring", kind: "spring", a: "mass", b: "", anchor: [0, 0, 0], connectedAnchor: [0, 0, 0], distance: 1, maxDistanceOnly: false, frequency: 1, dampingRatio: 0.3, breakForce: 0 });
  let crossed = false;
  for (let i = 0; i < 600; i++) {
    s.step(1 / 60);
    if ((s.state("mass")?.position[0] as number) < 1) crossed = true;
  }
  assert.ok(crossed, "the spring overshoots its rest length");
  assert.ok(Math.abs((s.state("mass")?.position[0] as number) - 1) < 0.05, "and settles at it");

  const f = new PhysicsEngine();
  f.setCollider(collider("door", { shape: "box", size: [2, 0.2, 1] }));
  f.setBody(body("door", [1, 0, 0]));
  f.setJoint({ id: "hinge", kind: "hinge", a: "door", b: "", anchor: [-1, 0, 0], connectedAnchor: [0, 0, 0], distance: 0, maxDistanceOnly: false, frequency: 0, dampingRatio: 0, breakForce: 0 });
  run(f, 2);
  const door = f.state("door") as { position: V; rotation: number };
  const hingePoint: V = [door.position[0] - Math.cos(door.rotation), door.position[1] - Math.sin(door.rotation), 0];
  assert.ok(Math.hypot(hingePoint[0], hingePoint[1]) < 0.05, "the hinge end stays pinned");
  assert.ok(Math.abs(door.rotation) > 0.5, "the door swings down");

  const glue = new PhysicsEngine();
  glue.setCollider(collider("shelf", { shape: "box", size: [1, 0.2, 1] }));
  glue.setBody(body("shelf", [0, 0, 0]));
  glue.setJoint({ id: "weld", kind: "fixed", a: "shelf", b: "", anchor: [0, 0, 0], connectedAnchor: [0, 0, 0], distance: 0, maxDistanceOnly: false, frequency: 0, dampingRatio: 0, breakForce: 30 });
  run(glue, 1);
  assert.ok(Math.abs(y(glue, "shelf")) < 0.02, "the weld holds against gravity");
  glue.addForce("shelf", [0, -5000, 0]);
  const broke = glue.step(1 / 60).brokenJoints;
  assert.deepEqual(broke, ["weld"]);
});

test("engine: area and buoyancy effectors", () => {
  const e = new PhysicsEngine();
  e.setCollider(collider("wind", { shape: "box", size: [4, 10, 1] }, { body: "", position: [0, 5, 0], isTrigger: true }));
  e.setEffector({ id: "up", collider: "wind", kind: "area", force: [0, 20, 0], magnitude: 0, surfaceLevel: 0, density: 0, drag: 0 });
  e.setCollider(collider("leaf", { shape: "circle", radius: 0.2 }));
  e.setBody(body("leaf", [0, 1, 0]));
  run(e, 1);
  assert.ok(y(e, "leaf") > 3, `the updraft lifts the leaf to ${y(e, "leaf")}`);

  const pool = new PhysicsEngine();
  ground(pool, -10);
  pool.setCollider(collider("water", { shape: "box", size: [10, 10, 1] }, { body: "", position: [0, -5, 0], isTrigger: true }));
  pool.setEffector({ id: "float", collider: "water", kind: "buoyancy", force: [0, 0, 0], magnitude: 0, surfaceLevel: 0, density: 2, drag: 2 });
  pool.setCollider(collider("duck", { shape: "box", size: [1, 1, 1] }));
  pool.setBody(body("duck", [0, 3, 0], { freezeRotation: true }));
  run(pool, 8);
  assert.ok(Math.abs(y(pool, "duck")) < 0.3, `the box floats at the surface (${y(pool, "duck")})`);
});

test("engine: a character controller slides along walls and stands on the floor", () => {
  const e = new PhysicsEngine();
  ground(e);
  e.setCollider(collider("wall", { shape: "box", size: [1, 4, 1] }, { body: "", position: [3, 2, 0] }));
  e.setCollider(collider("hero", { shape: "capsule", radius: 0.4, height: 1.8 }));
  e.setBody(body("hero", [0, 0.9, 0], { type: "kinematic" }));
  let r = e.moveCharacter("hero", [0, -0.1, 0]);
  assert.equal(r.grounded, true);
  assert.ok(Math.abs((r.position[1] as number) - 0.9) < 0.01);
  for (let i = 0; i < 20; i++) r = e.moveCharacter("hero", [0.3, 0, 0]);
  assert.ok(Math.abs((r.position[0] as number) - 2.1) < 0.02, `stopped by the wall at ${r.position[0]}`);
  assert.deepEqual(r.hits, ["wall"]);
  r = e.moveCharacter("hero", [0, 2, 0]);
  assert.equal(r.grounded, false);
});

test("engine 3D: spheres and boxes fall, stack, and roll off nothing", () => {
  const e = new PhysicsEngine();
  e.dimensions = 3;
  ground(e);
  e.setCollider(collider("ball", { shape: "sphere", radius: 0.5 }));
  e.setBody(body("ball", [0, 4, 2]));
  e.setCollider(collider("crate", { shape: "box", size: [1, 1, 1] }));
  e.setBody(body("crate", [3, 1, 0]));
  e.setCollider(collider("crate2", { shape: "box", size: [1, 1, 1] }));
  e.setBody(body("crate2", [3, 3, 0]));
  e.setCollider(collider("pill", { shape: "capsule", radius: 0.3, height: 1.6 }));
  e.setBody(body("pill", [-3, 4, -1]));
  run(e, 4);
  assert.ok(Math.abs(y(e, "ball") - 0.5) < 0.05, `ball at ${y(e, "ball")}`);
  assert.ok(Math.abs(y(e, "crate") - 0.5) < 0.05 && Math.abs(y(e, "crate2") - 1.5) < 0.08, `crates at ${y(e, "crate")}, ${y(e, "crate2")}`);
  assert.ok(Math.abs(y(e, "pill") - 0.8) < 0.05, `capsule at ${y(e, "pill")}`);
  assert.equal(e.state("ball")?.position[2], 2);
  const hit = e.raycast([0, 10, 2], [0, -1, 0], 20)[0];
  assert.equal(hit?.collider.id, "ball");
});

test("engine 3D: heightfield terrain — bodies rest on its surface, roll down slopes, characters walk over it, rays hit it", () => {
  const e = new PhysicsEngine();
  e.dimensions = 3;
  // 20 × 20, up to 4 high: a slope rising along +x (height = x / 20 + 0.5, times 4).
  const heights = Array.from({ length: 11 }, () => Array.from({ length: 11 }, (_, c) => c / 10));
  e.setCollider(collider("land", { shape: "heightfield", size: [20, 4, 20], heights } as never, { body: "", position: [0, 0, 0] }));
  assert.ok(Math.abs((e.heightAt(e.colliders.get("land") as ColliderDef, 5, 0)?.y as number) - 3) < 1e-9);
  e.setCollider(collider("ball", { shape: "sphere", radius: 0.5 }, { friction: 0 }));
  e.setBody(body("ball", [4, 6, 0]));
  e.setCollider(collider("crate", { shape: "box", size: [1, 1, 1] }, { friction: 1 }));
  e.setBody(body("crate", [-6, 3, 4]));
  run(e, 1.2);
  const ball = e.state("ball")?.position as V;
  assert.ok(ball[0] < 3.5, `the slippery ball slides downhill (x ${ball[0]})`);
  assert.ok(Math.abs(ball[1] - ((ball[0] / 20 + 0.5) * 4 + 0.5 / Math.cos(Math.atan(0.2)))) < 0.15, `and stays on the surface (y ${ball[1]})`);
  const crate = e.state("crate")?.position as V;
  assert.ok(crate[1] > (-6 / 20 + 0.5) * 4 && crate[1] < (-6 / 20 + 0.5) * 4 + 1, `the crate rests on the slope (y ${crate[1]})`);
  e.setCollider(collider("hero", { shape: "capsule", radius: 0.4, height: 1.6 }));
  e.setBody(body("hero", [-8, 2, -5], { type: "kinematic" }));
  let last = { position: [0, 0, 0] as V, grounded: false };
  for (let i = 0; i < 60; i++) last = e.moveCharacter("hero", [0.2, -0.3, 0]);
  assert.ok(last.position[0] > 3 && last.grounded, `walked uphill to x ${last.position[0]}`);
  assert.ok(Math.abs(last.position[1] - ((last.position[0] / 20 + 0.5) * 4 + 0.8)) < 0.2, `feet on the ground (y ${last.position[1]})`);
  const hit = e.raycast([0, 10, 0], [0, -1, 0], 20)[0];
  assert.equal(hit?.collider.id, "land");
  assert.ok(Math.abs((hit?.point[1] as number) - 2) < 0.01);
});
