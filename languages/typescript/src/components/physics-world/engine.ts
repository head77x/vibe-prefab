// SPDX-License-Identifier: Apache-2.0
/**
 * A small rigid-body physics engine (no dependencies, deterministic with a fixed step). The physics-world
 * component wraps it; nothing else uses it directly.
 *
 * 2D mode (x / y, rotation about z): circles, rotated boxes, capsules, and convex polygons, with linear
 * and angular motion. 3D mode: spheres, axis-aligned boxes, and vertical capsules, with linear motion only
 * (bodies do not spin from collisions). Contacts are solved with sequential impulses (restitution and
 * Coulomb friction) and a positional correction; joints are distance, spring, hinge (pin), and fixed.
 */

export type V = [number, number, number];
export type Shape =
  | { shape: "circle" | "sphere"; radius: number }
  | { shape: "box"; size: V }
  | { shape: "capsule"; radius: number; height: number }
  | { shape: "polygon"; points: [number, number][] }
  /** A terrain (3D): heights[row][col] from 0 to 1 times size[1], rows along z and columns along x, centered at the pose in x and z with its base at the pose's y. */
  | { shape: "heightfield"; size: V; heights: number[][] };
export type ColliderDef = Shape & {
  id: string;
  /** The body this collider moves with ("" or an unknown body: a fixed collider at `position`). */
  body: string;
  thing: string;
  layer: string;
  isTrigger: boolean;
  offset: V;
  friction: number;
  bounciness: number;
  /** Pose for colliders without a body (moved by their transform). */
  position: V;
  rotation: number;
};
export type BodyType = "dynamic" | "kinematic" | "static";
export type BodyDef = {
  id: string;
  type: BodyType;
  mass: number;
  drag: number;
  angularDrag: number;
  gravityScale: number;
  freezeRotation: boolean;
  /** Position axes that never move (Constraints / FreezePosition). */
  freeze: [boolean, boolean, boolean];
  position: V;
  rotation: number;
  velocity: V;
  angularVelocity: number;
  /** Applied every step (ConstantForce): a force in world space, and a torque (2D). */
  constantForce?: V;
  constantTorque?: number;
};
export type JointDef = {
  id: string;
  kind: "distance" | "spring" | "hinge" | "fixed";
  a: string;
  /** "" fixes the joint to the world at connectedAnchor. */
  b: string;
  anchor: V;
  connectedAnchor: V;
  /** Rest length (distance, spring); a negative value means "the length at creation". */
  distance: number;
  /** distance joint: only stop stretching beyond the distance (a rope). */
  maxDistanceOnly: boolean;
  frequency: number;
  dampingRatio: number;
  breakForce: number;
};
export type EffectorDef = {
  id: string;
  /** The trigger collider whose area the effector works in. */
  collider: string;
  kind: "area" | "point" | "buoyancy";
  force: V;
  /** point: force toward (negative) or away from (positive) the center. */
  magnitude: number;
  /** buoyancy: the fluid surface height (world y) and density; extra drag inside the area. */
  surfaceLevel: number;
  density: number;
  drag: number;
};
export type ContactEvent = {
  kind: "enter" | "stay" | "exit";
  trigger: boolean;
  a: ColliderDef;
  b: ColliderDef;
  point: V;
  /** From a toward b. */
  normal: V;
  /** Speed of b relative to a along the normal, at the first contact. */
  relativeSpeed: number;
};
export type RayHit = { collider: ColliderDef; point: V; normal: V; distance: number };

type Body = BodyDef & { invMass: number; invInertia: number; force: V; torque: number; sleeping: boolean };
type Manifold = { a: ColliderDef; b: ColliderDef; normal: V; depth: number; points: V[] };
type Pose = { p: V; r: number };
/** A shape as a convex core in world space (points / segment / polygon, or a 3D box) plus a radius. */
type Core = { pts: V[]; radius: number; box?: { min: V; max: V }; field?: boolean };

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V) => Math.sqrt(dot(a, a));
const norm = (a: V): V => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0];
};
const rot2 = (v: V, r: number): V => [v[0] * Math.cos(r) - v[1] * Math.sin(r), v[0] * Math.sin(r) + v[1] * Math.cos(r), v[2]];
/** 2D cross products: scalar r × v, and w × r. */
const cross2 = (r: V, v: V) => r[0] * v[1] - r[1] * v[0];
const crossW = (w: number, r: V): V => [-w * r[1], w * r[0], 0];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Closest points between segments p1-q1 and p2-q2 (points may be degenerate segments). */
function closestSegments(p1: V, q1: V, p2: V, q2: V): [V, V] {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  let s = 0;
  let t = 0;
  if (a <= 1e-12 && e <= 1e-12) return [p1, p2];
  if (a <= 1e-12) t = clamp(f / e, 0, 1);
  else {
    const c = dot(d1, r);
    if (e <= 1e-12) s = clamp(-c / a, 0, 1);
    else {
      const b = dot(d1, d2);
      const denom = a * e - b * b;
      s = denom > 1e-12 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  return [add(p1, mul(d1, s)), add(p2, mul(d2, t))];
}

export class PhysicsEngine {
  dimensions: 2 | 3 = 2;
  gravity: V = [0, -9.81, 0];
  iterations = 8;
  /** Layer pairs that meet; empty means every layer meets every layer. */
  pairs: [string, string][] = [];

  readonly bodies = new Map<string, Body>();
  readonly colliders = new Map<string, ColliderDef>();
  readonly joints = new Map<string, JointDef & { broken?: boolean }>();
  readonly effectors = new Map<string, EffectorDef>();
  #touching = new Map<string, ContactEvent>();
  #brokenJoints: string[] = [];

  // ----- setup -----

  setBody(def: BodyDef): void {
    const old = this.bodies.get(def.id);
    const inertia = this.#inertia(def.id, def.mass);
    const dynamic = def.type === "dynamic" && def.mass > 0;
    this.bodies.set(def.id, {
      ...def,
      position: this.#flat(def.position),
      velocity: this.#flat(def.velocity),
      invMass: dynamic ? 1 / def.mass : 0,
      invInertia: dynamic && !def.freezeRotation && this.dimensions === 2 && inertia > 0 ? 1 / inertia : 0,
      force: old?.force ?? [0, 0, 0],
      torque: old?.torque ?? 0,
      sleeping: false,
    });
  }

  removeBody(id: string): void {
    this.bodies.delete(id);
  }

  setCollider(def: ColliderDef): void {
    this.colliders.set(def.id, { ...def, position: this.#flat(def.position) });
    const body = this.bodies.get(def.body);
    if (body) this.setBody(body); // mass properties depend on the shapes
  }

  removeCollider(id: string): void {
    this.colliders.delete(id);
    for (const [key, e] of this.#touching) if (e.a.id === id || e.b.id === id) this.#touching.delete(key);
  }

  /** A negative distance is measured at the next step, once both bodies are in place. */
  setJoint(def: JointDef): void {
    this.joints.set(def.id, { ...def });
  }

  removeJoint(id: string): void {
    this.joints.delete(id);
  }

  setEffector(def: EffectorDef): void {
    this.effectors.set(def.id, { ...def });
  }

  removeEffector(id: string): void {
    this.effectors.delete(id);
  }

  /** Forces last one step (mode "force" / "acceleration"); impulses change velocity at once. */
  addForce(id: string, force: V, mode: "force" | "impulse" | "acceleration" | "velocityChange" = "force", point?: V): void {
    const b = this.bodies.get(id);
    if (!b || b.type !== "dynamic") return;
    const f = this.#flat(force);
    b.sleeping = false;
    if (mode === "force") b.force = add(b.force, f);
    else if (mode === "acceleration") b.force = add(b.force, mul(f, b.mass));
    else if (mode === "impulse") b.velocity = add(b.velocity, mul(f, b.invMass));
    else b.velocity = add(b.velocity, f);
    if (point && this.dimensions === 2 && (mode === "force" || mode === "impulse")) {
      const torque = cross2(sub(this.#flat(point), b.position), f);
      if (mode === "force") b.torque += torque;
      else b.angularVelocity += torque * b.invInertia;
    }
  }

  addTorque(id: string, torque: number, mode: "force" | "impulse" = "force"): void {
    const b = this.bodies.get(id);
    if (!b || b.type !== "dynamic") return;
    if (mode === "force") b.torque += torque;
    else b.angularVelocity += torque * b.invInertia;
  }

  // ----- simulation -----

  /** Advance by dt seconds; answers the contact events and the joints that broke. */
  step(dt: number): { events: ContactEvent[]; brokenJoints: string[] } {
    this.#brokenJoints = [];
    const dyn = [...this.bodies.values()].filter((b) => b.type === "dynamic");
    // Forces → velocities.
    for (const j of this.joints.values()) if (j.distance < 0) j.distance = len(sub(this.#anchorB(j), this.#anchorA(j)));
    for (const b of dyn) {
      if (b.constantForce) b.force = add(b.force, this.#flat(b.constantForce));
      if (b.constantTorque) b.torque += b.constantTorque;
      const g = mul(this.#flat(this.gravity), b.gravityScale);
      b.velocity = add(b.velocity, mul(add(g, mul(b.force, b.invMass)), dt));
      b.angularVelocity += b.torque * b.invInertia * dt;
    }
    this.#applyEffectors(dt);
    this.#applySprings(dt);
    for (const b of dyn) {
      b.velocity = mul(b.velocity, 1 / (1 + b.drag * dt));
      b.angularVelocity /= 1 + b.angularDrag * dt;
      this.#freeze(b);
      b.force = [0, 0, 0];
      b.torque = 0;
    }
    // Contacts.
    const manifolds = this.#detect();
    const solid = manifolds.filter((m) => !m.a.isTrigger && !m.b.isTrigger);
    const firstSpeed = new Map<Manifold, number>();
    for (const m of solid) firstSpeed.set(m, this.#normalSpeed(m));
    const bias = solid.map((m) => {
      const e = Math.max(m.a.bounciness, m.b.bounciness);
      const vn = firstSpeed.get(m) ?? 0;
      return vn < -0.5 ? -e * vn : 0;
    });
    const accumulated = solid.map((m) => m.points.map(() => 0));
    const accumulatedFriction = solid.map((m) => m.points.map(() => 0));
    for (let it = 0; it < this.iterations; it++) {
      solid.forEach((m, i) => this.#solveContact(m, bias[i] as number, accumulated[i] as number[], accumulatedFriction[i] as number[]));
      for (const j of this.joints.values()) if (j.kind !== "spring") this.#solveJoint(j, dt);
    }
    // Velocities → positions.
    for (const b of this.bodies.values()) {
      if (b.type === "static") continue;
      this.#freeze(b);
      b.position = this.#flat(add(b.position, mul(b.velocity, dt)));
      if (this.dimensions === 2) b.rotation += b.angularVelocity * dt;
    }
    // Push overlapping bodies apart, and pull joints together.
    for (const m of this.#detect().filter((m) => !m.a.isTrigger && !m.b.isTrigger)) this.#correct(m);
    for (let it = 0; it < 3; it++) for (const j of this.joints.values()) if (j.kind === "hinge" || j.kind === "fixed" || (j.kind === "distance" && !j.maxDistanceOnly)) this.#correctJoint(j);
    return { events: this.#events(manifolds, firstSpeed), brokenJoints: this.#brokenJoints };
  }

  // ----- queries -----

  /** Bodies' current state (for the rigidbody components). */
  state(id: string): { position: V; rotation: number; velocity: V; angularVelocity: number } | null {
    const b = this.bodies.get(id);
    return b ? { position: [...b.position], rotation: b.rotation, velocity: [...b.velocity], angularVelocity: b.angularVelocity } : null;
  }

  teleport(id: string, position?: V, rotation?: number, velocity?: V): void {
    const b = this.bodies.get(id);
    if (!b) return;
    if (position) b.position = this.#flat(position);
    if (rotation !== undefined) b.rotation = rotation;
    if (velocity) b.velocity = this.#flat(velocity);
    b.sleeping = false;
  }

  /** The first colliders a ray hits, nearest first (sphere tracing against each shape's distance field). */
  raycast(origin: V, direction: V, maxDistance: number, layers: string[] = [], includeTriggers = false): RayHit[] {
    const o = this.#flat(origin);
    const d = norm(this.#flat(direction));
    const hits: RayHit[] = [];
    for (const c of this.colliders.values()) {
      if (c.isTrigger && !includeTriggers) continue;
      if (layers.length > 0 && !layers.includes(c.layer)) continue;
      let t = 0;
      for (let i = 0; i < 200 && t <= maxDistance; i++) {
        const p = add(o, mul(d, t));
        const dist = this.#sdf(c, p);
        if (dist < 1e-4) {
          hits.push({ collider: c, point: p, normal: this.#sdfNormal(c, p), distance: t });
          break;
        }
        t += Math.max(dist, 1e-4);
      }
    }
    return hits.sort((a, b) => a.distance - b.distance);
  }

  /** Colliders that touch a circle / sphere. */
  overlap(center: V, radius: number, layers: string[] = [], includeTriggers = true): ColliderDef[] {
    const p = this.#flat(center);
    return [...this.colliders.values()].filter((c) => (includeTriggers || !c.isTrigger) && (layers.length === 0 || layers.includes(c.layer)) && this.#sdf(c, p) <= radius);
  }

  /**
   * Move a kinematic body (a character) by delta, sliding along solid colliders instead of passing
   * through them. Answers where it ended and whether it stands on something.
   */
  moveCharacter(id: string, delta: V, stepOffset = 0): { position: V; grounded: boolean; ceiling: boolean; hits: string[] } {
    const b = this.bodies.get(id);
    if (!b) return { position: [0, 0, 0], grounded: false, ceiling: false, hits: [] };
    b.position = this.#flat(add(b.position, delta));
    let grounded = false;
    let ceiling = false;
    const hits = new Set<string>();
    for (let it = 0; it < 4; it++) {
      const ms = this.#detect().filter((m) => !m.a.isTrigger && !m.b.isTrigger && (m.a.body === id) !== (m.b.body === id));
      if (ms.length === 0) break;
      for (const m of ms) {
        // Normal pointing out of the other collider, toward the character.
        const n = m.a.body === id ? mul(m.normal, -1) : m.normal;
        const other = m.a.body === id ? m.b : m.a;
        hits.add(other.thing);
        if (n[1] > 0.7) grounded = true;
        if (n[1] < -0.7) ceiling = true;
        // A low step is climbed instead of pushed against.
        if (stepOffset > 0 && Math.abs(n[1]) < 0.3 && m.depth < 0.5) {
          const up: V = [b.position[0], b.position[1] + stepOffset, b.position[2]];
          const save = b.position;
          b.position = up;
          if (this.#detect().some((x) => !x.a.isTrigger && !x.b.isTrigger && (x.a.body === id || x.b.body === id) && x.depth > 1e-3)) b.position = save;
          else continue;
        }
        // On walkable ground, rise straight up out of it instead of sliding back down the slope.
        const push: V = n[1] > 0.7 ? [0, (m.depth + 1e-4) / n[1], 0] : mul(n, m.depth + 1e-4);
        b.position = this.#flat(add(b.position, push));
      }
    }
    if (!grounded) {
      // Standing still on a floor still counts as grounded.
      const feet: V = add(b.position, [0, -0.02, 0]);
      const save = b.position;
      b.position = feet;
      grounded = this.#detect().some((m) => !m.a.isTrigger && !m.b.isTrigger && (m.a.body === id) !== (m.b.body === id) && (m.a.body === id ? -m.normal[1] : m.normal[1]) > 0.7);
      b.position = save;
    }
    return { position: [...b.position], grounded, ceiling, hits: [...hits] };
  }

  // ----- internals: shapes -----

  #flat(v: V): V {
    return this.dimensions === 2 ? [v[0], v[1], 0] : [v[0], v[1], v[2]];
  }

  #pose(c: ColliderDef): Pose {
    const b = this.bodies.get(c.body);
    const base = b ? { p: b.position, r: b.rotation } : { p: c.position, r: c.rotation };
    const r = this.dimensions === 2 ? base.r : 0;
    return { p: this.#flat(add(base.p, this.dimensions === 2 ? rot2(c.offset, r) : c.offset)), r };
  }

  /** The shape as a convex core (points, segment, or polygon, in world space) plus a radius. */
  #core(c: ColliderDef): Core {
    const { p, r } = this.#pose(c);
    switch (c.shape) {
      case "circle":
      case "sphere":
        return { pts: [p], radius: c.radius };
      case "capsule": {
        const half = Math.max(0, c.height / 2 - c.radius);
        const axis = this.dimensions === 2 ? rot2([0, half, 0], r) : ([0, half, 0] as V);
        return { pts: [sub(p, axis), add(p, axis)], radius: c.radius };
      }
      case "box": {
        const [w, h, d] = [c.size[0] / 2, c.size[1] / 2, c.size[2] / 2];
        if (this.dimensions === 3) return { pts: [], radius: 0, box: { min: [p[0] - w, p[1] - h, p[2] - d], max: [p[0] + w, p[1] + h, p[2] + d] } };
        return { pts: ([[-w, -h, 0], [w, -h, 0], [w, h, 0], [-w, h, 0]] as V[]).map((v) => add(p, rot2(v, r))), radius: 0 };
      }
      case "polygon":
        return { pts: c.points.map(([x, y]) => add(p, rot2([x, y, 0], r))), radius: 0 };
      case "heightfield": {
        const [w, h, d] = [c.size[0] / 2, c.size[1], c.size[2] / 2];
        return { pts: [], radius: 0, field: true, box: { min: [p[0] - w, p[1], p[2] - d], max: [p[0] + w, p[1] + h, p[2] + d] } };
      }
    }
  }

  /** The terrain's height and surface normal under (x, z), or null outside it (bilinear between samples). */
  heightAt(c: ColliderDef, x: number, z: number): { y: number; normal: V } | null {
    if (c.shape !== "heightfield") return null;
    const { p } = this.#pose(c);
    const rows = c.heights.length;
    const cols = c.heights[0]?.length ?? 0;
    if (rows < 2 || cols < 2) return null;
    const u = ((x - p[0]) / c.size[0] + 0.5) * (cols - 1);
    const v = ((z - p[2]) / c.size[2] + 0.5) * (rows - 1);
    if (u < 0 || v < 0 || u > cols - 1 || v > rows - 1) return null;
    const sample = (col: number, row: number) => (c.heights[clamp(row, 0, rows - 1)]?.[clamp(col, 0, cols - 1)] ?? 0) * c.size[1];
    const [i, j] = [Math.min(Math.floor(u), cols - 2), Math.min(Math.floor(v), rows - 2)];
    const [fu, fv] = [u - i, v - j];
    const y = p[1] + (sample(i, j) * (1 - fu) + sample(i + 1, j) * fu) * (1 - fv) + (sample(i, j + 1) * (1 - fu) + sample(i + 1, j + 1) * fu) * fv;
    // Slopes along x and z from the cell's edges.
    const dx = ((sample(i + 1, j) - sample(i, j)) * (1 - fv) + (sample(i + 1, j + 1) - sample(i, j + 1)) * fv) / (c.size[0] / (cols - 1));
    const dz = ((sample(i, j + 1) - sample(i, j)) * (1 - fu) + (sample(i + 1, j + 1) - sample(i + 1, j)) * fu) / (c.size[2] / (rows - 1));
    return { y, normal: norm([-dx, 1, -dz]) };
  }

  #aabb(c: ColliderDef): { min: V; max: V } {
    const core = this.#core(c);
    if (core.box) return core.box;
    const min: V = [Infinity, Infinity, Infinity];
    const max: V = [-Infinity, -Infinity, -Infinity];
    for (const q of core.pts) for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i] as number, (q[i] as number) - core.radius);
      max[i] = Math.max(max[i] as number, (q[i] as number) + core.radius);
    }
    return { min, max };
  }

  #area(c: ColliderDef): number {
    switch (c.shape) {
      case "circle":
        return Math.PI * c.radius ** 2;
      case "sphere":
        return (4 / 3) * Math.PI * c.radius ** 3;
      case "capsule":
        return this.dimensions === 2 ? Math.PI * c.radius ** 2 + 2 * c.radius * Math.max(0, c.height - 2 * c.radius) : Math.PI * c.radius ** 2 * (Math.max(0, c.height - 2 * c.radius) + (4 / 3) * c.radius);
      case "box":
        return this.dimensions === 2 ? c.size[0] * c.size[1] : c.size[0] * c.size[1] * c.size[2];
      case "heightfield":
        return c.size[0] * c.size[2];
      case "polygon": {
        let a = 0;
        c.points.forEach(([x1, y1], i) => {
          const [x2, y2] = c.points[(i + 1) % c.points.length] as [number, number];
          a += x1 * y2 - x2 * y1;
        });
        return Math.abs(a) / 2;
      }
    }
  }

  /** Moment of inertia about the body center (2D), from its colliders, sharing the mass by area. */
  #inertia(body: string, mass: number): number {
    const cs = [...this.colliders.values()].filter((c) => c.body === body && !c.isTrigger);
    const total = cs.reduce((s, c) => s + this.#area(c), 0);
    if (total <= 0) return 0;
    let inertia = 0;
    for (const c of cs) {
      const m = (mass * this.#area(c)) / total;
      const off = c.offset[0] ** 2 + c.offset[1] ** 2;
      let own = 0;
      if (c.shape === "circle" || c.shape === "sphere") own = 0.5 * m * c.radius ** 2;
      else if (c.shape === "box") own = (m * (c.size[0] ** 2 + c.size[1] ** 2)) / 12;
      else if (c.shape === "capsule") own = (m * ((2 * c.radius) ** 2 + c.height ** 2)) / 12;
      else if (c.shape === "polygon") {
        let num = 0;
        let den = 0;
        c.points.forEach(([x1, y1], i) => {
          const [x2, y2] = c.points[(i + 1) % c.points.length] as [number, number];
          const cr = Math.abs(x1 * y2 - x2 * y1);
          num += cr * (x1 * x1 + x1 * x2 + x2 * x2 + y1 * y1 + y1 * y2 + y2 * y2);
          den += cr;
        });
        own = den > 0 ? (m * num) / (6 * den) : 0;
      }
      inertia += own + m * off;
    }
    return inertia;
  }

  /** Signed distance from p to the collider's surface (negative inside). */
  #sdf(c: ColliderDef, p: V): number {
    const core = this.#core(c);
    if (core.field) {
      const at = this.heightAt(c, p[0], p[2]);
      if (at) return (p[1] - at.y) * at.normal[1];
    }
    if (core.box) {
      const center = mul(add(core.box.min, core.box.max), 0.5);
      const half = mul(sub(core.box.max, core.box.min), 0.5);
      const q = sub(p, center).map((v, i) => Math.abs(v) - (half[i] as number)) as V;
      const outside = len(q.map((v) => Math.max(v, 0)) as V);
      return outside + Math.min(Math.max(q[0], q[1], q[2]), 0);
    }
    if (core.pts.length <= 2) {
      const [a, b] = [core.pts[0] as V, (core.pts[1] ?? core.pts[0]) as V];
      const [, q] = closestSegments(p, p, a, b);
      return len(sub(p, q)) - core.radius;
    }
    // Convex polygon (2D).
    let inside = -Infinity;
    let outside = Infinity;
    const pts = this.#ccw(core.pts);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as V;
      const b = pts[(i + 1) % pts.length] as V;
      const n = norm([b[1] - a[1], -(b[0] - a[0]), 0]);
      inside = Math.max(inside, dot(sub(p, a), n));
      const [, q] = closestSegments(p, p, a, b);
      outside = Math.min(outside, len(sub(p, q)));
    }
    return inside <= 0 ? inside : outside;
  }

  #sdfNormal(c: ColliderDef, p: V): V {
    const e = 1e-4;
    const g: V = [this.#sdf(c, add(p, [e, 0, 0])) - this.#sdf(c, sub(p, [e, 0, 0])), this.#sdf(c, add(p, [0, e, 0])) - this.#sdf(c, sub(p, [0, e, 0])), this.dimensions === 3 ? this.#sdf(c, add(p, [0, 0, e])) - this.#sdf(c, sub(p, [0, 0, e])) : 0];
    return norm(g);
  }

  #ccw(pts: V[]): V[] {
    let a = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length] as V;
      a += p[0] * q[1] - q[0] * p[1];
    });
    return a >= 0 ? pts : [...pts].reverse();
  }

  // ----- internals: collision detection -----

  #meets(a: ColliderDef, b: ColliderDef): boolean {
    if (this.pairs.length === 0) return true;
    return this.pairs.some(([x, y]) => (x === a.layer && y === b.layer) || (x === b.layer && y === a.layer));
  }

  #detect(): Manifold[] {
    const list = [...this.colliders.values()];
    const boxes = list.map((c) => this.#aabb(c));
    const out: Manifold[] = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i] as ColliderDef, list[j] as ColliderDef];
        if (a.body && a.body === b.body) continue;
        if (a.thing === b.thing && !this.bodies.has(a.body)) continue;
        const ba = this.bodies.get(a.body);
        const bb = this.bodies.get(b.body);
        const movable = (ba && ba.type !== "static") || (bb && bb.type !== "static") || a.isTrigger || b.isTrigger || (!ba && !bb);
        if (!movable || !this.#meets(a, b)) continue;
        const [x, y] = [boxes[i] as { min: V; max: V }, boxes[j] as { min: V; max: V }];
        if (x.max[0] < y.min[0] || y.max[0] < x.min[0] || x.max[1] < y.min[1] || y.max[1] < x.min[1] || (this.dimensions === 3 && (x.max[2] < y.min[2] || y.max[2] < x.min[2]))) continue;
        const m = this.#collide(a, b);
        if (m) out.push(m);
      }
    }
    return out;
  }

  #collide(a: ColliderDef, b: ColliderDef): Manifold | null {
    const ca = this.#core(a);
    const cb = this.#core(b);
    if (ca.field || cb.field) return ca.field && cb.field ? null : this.#collideField(a, b, ca.field ? a : b, ca.field ? cb : ca);
    if (ca.box || cb.box) return this.#collide3dBox(a, b, ca, cb);
    // Polygon pairs: separating axis with clipping (two contact points keep stacks steady).
    if (ca.pts.length > 2 && cb.pts.length > 2) return this.#collidePolygons(a, b, this.#ccw(ca.pts), this.#ccw(cb.pts));
    const r = ca.radius + cb.radius;
    // A rounded shape (point / segment) against another rounded shape.
    if (ca.pts.length <= 2 && cb.pts.length <= 2) {
      const [pa, pb] = closestSegments(ca.pts[0] as V, (ca.pts[1] ?? ca.pts[0]) as V, cb.pts[0] as V, (cb.pts[1] ?? cb.pts[0]) as V);
      const d = sub(pb, pa);
      const dist = len(d);
      if (dist >= r) return null;
      const n = dist > 1e-9 ? mul(d, 1 / dist) : ([0, 1, 0] as V);
      return { a, b, normal: n, depth: r - dist, points: [add(pa, mul(n, ca.radius - (r - dist) / 2))] };
    }
    // A rounded shape against a polygon (2D).
    const flip = ca.pts.length > 2;
    const [round, poly] = flip ? [cb, ca] : [ca, cb];
    const pts = this.#ccw(poly.pts);
    const seg = [round.pts[0] as V, (round.pts[1] ?? round.pts[0]) as V];
    // Deepest separating axis among the polygon's edge normals and the segment's own normal.
    let best = { depth: Infinity, normal: [0, 1, 0] as V };
    const axes: V[] = pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length] as V;
      return norm([q[1] - p[1], -(q[0] - p[0]), 0]);
    });
    if (round.pts.length === 2) {
      const d = sub(seg[1] as V, seg[0] as V);
      axes.push(norm([d[1], -d[0], 0]), norm([-d[1], d[0], 0]));
    }
    let separatedByAxis = false;
    for (const n of axes) {
      const pmin = Math.min(...pts.map((p) => dot(p, n)));
      const pmax = Math.max(...pts.map((p) => dot(p, n)));
      const smin = Math.min(...seg.map((p) => dot(p, n))) - round.radius;
      const smax = Math.max(...seg.map((p) => dot(p, n))) + round.radius;
      const overlap = Math.min(pmax, smax) - Math.max(pmin, smin);
      if (overlap <= 0) {
        separatedByAxis = true;
        break;
      }
      if (overlap < best.depth) {
        const dirToRound = dot(sub(mul(add(seg[0] as V, seg[1] as V), 0.5), mul(pts.reduce((s, p) => add(s, p), [0, 0, 0] as V), 1 / pts.length)), n);
        best = { depth: overlap, normal: dirToRound >= 0 ? n : mul(n, -1) };
      }
    }
    if (separatedByAxis && round.radius === 0) return null;
    // Exact distance from the segment to the polygon's edges (rounded corners).
    let closest = { dist: Infinity, onRound: seg[0] as V, onPoly: pts[0] as V };
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = closestSegments(seg[0] as V, seg[1] as V, pts[i] as V, pts[(i + 1) % pts.length] as V);
      const dist = len(sub(x, y));
      if (dist < closest.dist) closest = { dist, onRound: x, onPoly: y };
    }
    const coreInside = seg.some((p) => this.#insidePolygon(pts, p));
    if (!coreInside) {
      if (closest.dist >= round.radius) return null;
      const n = closest.dist > 1e-9 ? norm(sub(closest.onRound, closest.onPoly)) : best.normal;
      // n points from the polygon toward the round shape.
      // n points from the polygon toward the round shape; the manifold normal goes from a to b.
      return { a, b, normal: flip ? n : mul(n, -1), depth: round.radius - closest.dist, points: [closest.onPoly] };
    }
    const n = best.normal; // from polygon toward round
    const deepest = seg.reduce((p, q) => (dot(q, n) < dot(p, n) ? q : p));
    const point = sub(deepest, mul(n, round.radius));
    // The manifold normal goes from a to b.
    return { a, b, normal: flip ? n : mul(n, -1), depth: best.depth, points: [point] };
  }

  /** A shape against a terrain: its lowest points (sphere / capsule ends less their radius, box corners) below the surface. */
  #collideField(a: ColliderDef, b: ColliderDef, field: ColliderDef, other: Core): Manifold | null {
    if (this.dimensions !== 3) return null;
    const probes: { p: V; radius: number }[] = other.box
      ? [0, 1].flatMap((ix) => [0, 1].map((iz) => ({ p: [ix ? other.box!.max[0] : other.box!.min[0], other.box!.min[1], iz ? other.box!.max[2] : other.box!.min[2]] as V, radius: 0 }))).concat([{ p: [(other.box.min[0] + other.box.max[0]) / 2, other.box.min[1], (other.box.min[2] + other.box.max[2]) / 2], radius: 0 }])
      : other.pts.map((p) => ({ p, radius: other.radius }));
    let deepest: { depth: number; normal: V } | null = null;
    const points: V[] = [];
    for (const { p, radius } of probes) {
      const at = this.heightAt(field, p[0], p[2]);
      if (!at) continue;
      const depth = radius - (p[1] - at.y) * at.normal[1];
      if (depth <= 0) continue;
      points.push(sub(p, mul(at.normal, radius)));
      if (!deepest || depth > deepest.depth) deepest = { depth, normal: at.normal };
    }
    if (!deepest) return null;
    // The manifold normal goes from a to b; the terrain's normal points up toward the other shape.
    return { a, b, normal: field === a ? deepest.normal : mul(deepest.normal, -1), depth: deepest.depth, points };
  }

  #insidePolygon(pts: V[], p: V): boolean {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as V;
      const b = pts[(i + 1) % pts.length] as V;
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) return false;
    }
    return true;
  }

  #collidePolygons(a: ColliderDef, b: ColliderDef, pa: V[], pb: V[]): Manifold | null {
    const axis = (poly: V[], other: V[]) => {
      let best = { sep: -Infinity, index: 0, normal: [0, 1, 0] as V };
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i] as V;
        const q = poly[(i + 1) % poly.length] as V;
        const n = norm([q[1] - p[1], -(q[0] - p[0]), 0]);
        const sep = Math.min(...other.map((o) => dot(sub(o, p), n)));
        if (sep > best.sep) best = { sep, index: i, normal: n };
      }
      return best;
    };
    const fa = axis(pa, pb);
    if (fa.sep > 0) return null;
    const fb = axis(pb, pa);
    if (fb.sep > 0) return null;
    // Reference face: the one with the least penetration (prefer a).
    const useA = fa.sep >= fb.sep - 1e-3;
    const [ref, inc, face] = useA ? [pa, pb, fa] : [pb, pa, fb];
    const r1 = ref[face.index] as V;
    const r2 = ref[(face.index + 1) % ref.length] as V;
    const n = face.normal;
    // Incident edge: the most anti-parallel face of the other polygon.
    let incIndex = 0;
    let minDot = Infinity;
    for (let i = 0; i < inc.length; i++) {
      const p = inc[i] as V;
      const q = inc[(i + 1) % inc.length] as V;
      const d = dot(norm([q[1] - p[1], -(q[0] - p[0]), 0]), n);
      if (d < minDot) {
        minDot = d;
        incIndex = i;
      }
    }
    let points: V[] = [inc[incIndex] as V, inc[(incIndex + 1) % inc.length] as V];
    const tangent = norm(sub(r2, r1));
    const clip = (pts: V[], dir: V, offset: number): V[] => {
      const out: V[] = [];
      const [p, q] = [pts[0] as V, pts[1] as V];
      const dp = dot(dir, p) - offset;
      const dq = dot(dir, q) - offset;
      if (dp <= 0) out.push(p);
      if (dq <= 0) out.push(q);
      if (dp * dq < 0) out.push(add(p, mul(sub(q, p), dp / (dp - dq))));
      return out;
    };
    points = clip(points, mul(tangent, -1), -dot(tangent, r1));
    if (points.length < 2) return null;
    points = clip(points, tangent, dot(tangent, r2));
    if (points.length < 2) return null;
    const contacts = points.filter((p) => dot(sub(p, r1), n) <= 0);
    if (contacts.length === 0) return null;
    const depth = Math.max(...contacts.map((p) => -dot(sub(p, r1), n)));
    const normal = useA ? n : mul(n, -1);
    return { a, b, normal, depth, points: contacts };
  }

  /** 3D: boxes (axis-aligned) against boxes, spheres, and capsules. */
  #collide3dBox(a: ColliderDef, b: ColliderDef, ca: Core, cb: Core): Manifold | null {
    if (ca.box && cb.box) {
      const overlap = [0, 1, 2].map((i) => Math.min(ca.box!.max[i] as number, cb.box!.max[i] as number) - Math.max(ca.box!.min[i] as number, cb.box!.min[i] as number));
      if (overlap.some((o) => o <= 0)) return null;
      const axis = overlap.indexOf(Math.min(...overlap));
      const centerA = mul(add(ca.box.min, ca.box.max), 0.5);
      const centerB = mul(add(cb.box.min, cb.box.max), 0.5);
      const normal: V = [0, 0, 0];
      normal[axis] = (centerB[axis] as number) >= (centerA[axis] as number) ? 1 : -1;
      const point = [0, 1, 2].map((i) => (Math.max(ca.box!.min[i] as number, cb.box!.min[i] as number) + Math.min(ca.box!.max[i] as number, cb.box!.max[i] as number)) / 2) as V;
      return { a, b, normal, depth: overlap[axis] as number, points: [point] };
    }
    const flip = !ca.box;
    const box = (flip ? cb.box : ca.box) as { min: V; max: V };
    const round = flip ? ca : cb;
    const s0 = round.pts[0] as V;
    const s1 = (round.pts[1] ?? round.pts[0]) as V;
    // Closest points between the segment and the box, by alternating projections.
    const clampBox = (p: V): V => [clamp(p[0], box.min[0], box.max[0]), clamp(p[1], box.min[1], box.max[1]), clamp(p[2], box.min[2], box.max[2])];
    let onSeg = mul(add(s0, s1), 0.5);
    let onBox = clampBox(onSeg);
    for (let i = 0; i < 8; i++) {
      [onSeg] = closestSegments(s0, s1, onBox, onBox);
      onBox = clampBox(onSeg);
    }
    const d = sub(onSeg, onBox);
    const dist = len(d);
    let normal: V; // from box toward the round shape
    let depth: number;
    if (dist > 1e-9) {
      if (dist >= round.radius) return null;
      normal = mul(d, 1 / dist);
      depth = round.radius - dist;
    } else {
      // The core is inside the box: leave by the nearest face.
      const toMin = sub(onSeg, box.min);
      const toMax = sub(box.max, onSeg);
      const faces = [toMin[0], toMax[0], toMin[1], toMax[1], toMin[2], toMax[2]];
      const f = faces.indexOf(Math.min(...faces));
      normal = [0, 0, 0];
      normal[Math.floor(f / 2)] = f % 2 === 0 ? -1 : 1;
      depth = (faces[f] as number) + round.radius;
    }
    return { a, b, normal: flip ? mul(normal, -1) : normal, depth, points: [onBox] };
  }

  // ----- internals: solving -----

  #bodyOf(c: ColliderDef): Body | undefined {
    const b = this.bodies.get(c.body);
    return b && b.type !== "static" ? b : undefined;
  }

  #velocityAt(b: Body | undefined, p: V): V {
    if (!b) return [0, 0, 0];
    return this.dimensions === 2 ? add(b.velocity, crossW(b.angularVelocity, sub(p, b.position))) : b.velocity;
  }

  #normalSpeed(m: Manifold): number {
    const p = m.points[0] as V;
    return dot(sub(this.#velocityAt(this.#bodyOf(m.b), p), this.#velocityAt(this.#bodyOf(m.a), p)), m.normal);
  }

  #impulse(b: Body | undefined, p: V, j: V): void {
    if (!b || b.type !== "dynamic") return;
    b.velocity = add(b.velocity, mul(j, b.invMass));
    if (this.dimensions === 2) b.angularVelocity += cross2(sub(p, b.position), j) * b.invInertia;
  }

  #effMass(a: Body | undefined, b: Body | undefined, p: V, n: V): number {
    const k = (body: Body | undefined) => {
      if (!body || body.type !== "dynamic") return 0;
      const rn = this.dimensions === 2 ? cross2(sub(p, body.position), n) : 0;
      return body.invMass + rn * rn * body.invInertia;
    };
    return k(a) + k(b);
  }

  /** One iteration for one contact: normal and friction impulses, each clamped on its running total. */
  #solveContact(m: Manifold, bounce: number, acc: number[], accFriction: number[]): void {
    const a = this.#bodyOf(m.a);
    const b = this.#bodyOf(m.b);
    if ((!a || a.type !== "dynamic") && (!b || b.type !== "dynamic")) return;
    const friction = Math.sqrt(Math.max(0, m.a.friction) * Math.max(0, m.b.friction));
    m.points.forEach((p, i) => {
      const k = this.#effMass(a, b, p, m.normal);
      if (k <= 0) return;
      const rel = sub(this.#velocityAt(b, p), this.#velocityAt(a, p));
      const vn = dot(rel, m.normal);
      let jn = (-vn + bounce) / k;
      const old = acc[i] as number;
      acc[i] = Math.max(0, old + jn);
      jn = (acc[i] as number) - old;
      const J = mul(m.normal, jn);
      this.#impulse(a, p, mul(J, -1));
      this.#impulse(b, p, J);
      // Friction, along the sliding direction.
      const rel2 = sub(this.#velocityAt(b, p), this.#velocityAt(a, p));
      const tv = sub(rel2, mul(m.normal, dot(rel2, m.normal)));
      const speed = len(tv);
      if (speed < 1e-9) return;
      const t = mul(tv, 1 / speed);
      const kt = this.#effMass(a, b, p, t);
      if (kt <= 0) return;
      // Friction opposes sliding; the total over all iterations stays within friction × normal impulse.
      const limit = friction * (acc[i] as number);
      const oldT = accFriction[i] as number;
      accFriction[i] = clamp(oldT + speed / kt, 0, limit);
      const jt = -((accFriction[i] as number) - oldT);
      const Jt = mul(t, jt);
      this.#impulse(a, p, mul(Jt, -1));
      this.#impulse(b, p, Jt);
    });
  }

  #correct(m: Manifold): void {
    const a = this.#bodyOf(m.a);
    const b = this.#bodyOf(m.b);
    const ia = a?.type === "dynamic" ? a.invMass : 0;
    const ib = b?.type === "dynamic" ? b.invMass : 0;
    if (ia + ib <= 0) return;
    const fix = (Math.max(m.depth - 0.005, 0) / (ia + ib)) * 0.8;
    if (a && ia > 0) a.position = this.#flat(sub(a.position, mul(m.normal, fix * ia)));
    if (b && ib > 0) b.position = this.#flat(add(b.position, mul(m.normal, fix * ib)));
  }

  #freeze(b: Body): void {
    b.freeze.forEach((f, i) => {
      if (f) b.velocity[i] = 0;
    });
    if (b.freezeRotation) b.angularVelocity = 0;
  }

  // ----- internals: joints -----

  #anchorA(j: JointDef): V {
    const a = this.bodies.get(j.a);
    if (!a) return this.#flat(j.anchor);
    return add(a.position, this.dimensions === 2 ? rot2(j.anchor, a.rotation) : j.anchor);
  }

  #anchorB(j: JointDef): V {
    const b = this.bodies.get(j.b);
    if (!b) return this.#flat(j.connectedAnchor);
    return add(b.position, this.dimensions === 2 ? rot2(j.connectedAnchor, b.rotation) : j.connectedAnchor);
  }

  #applySprings(dt: number): void {
    for (const j of this.joints.values()) {
      if (j.kind !== "spring") continue;
      const a = this.bodies.get(j.a);
      const b = this.bodies.get(j.b);
      const pa = this.#anchorA(j);
      const pb = this.#anchorB(j);
      const d = sub(pb, pa);
      const l = len(d);
      if (l < 1e-9) continue;
      const n = mul(d, 1 / l);
      const massA = a?.type === "dynamic" ? a.mass : Infinity;
      const massB = b?.type === "dynamic" ? b.mass : Infinity;
      const m = 1 / ((Number.isFinite(massA) ? 1 / massA : 0) + (Number.isFinite(massB) ? 1 / massB : 0) || 1);
      const omega = 2 * Math.PI * Math.max(0.01, j.frequency);
      const k = m * omega * omega;
      const c = 2 * m * j.dampingRatio * omega;
      const relVel = dot(sub(this.#velocityAt(b, pb), this.#velocityAt(a, pa)), n);
      const f = mul(n, k * (l - j.distance) + c * relVel);
      this.#impulse(a, pa, mul(f, dt));
      this.#impulse(b, pb, mul(f, -dt));
    }
  }

  #solveJoint(j: JointDef & { broken?: boolean }, dt: number): void {
    const a = this.bodies.get(j.a);
    const b = this.bodies.get(j.b);
    const pa = this.#anchorA(j);
    const pb = this.#anchorB(j);
    const rel = sub(this.#velocityAt(b, pb), this.#velocityAt(a, pa));
    let applied = 0;
    if (j.kind === "distance") {
      const d = sub(pb, pa);
      const l = len(d);
      if (l < 1e-9) return;
      const n = mul(d, 1 / l);
      if (j.maxDistanceOnly && l < j.distance) return;
      const k = this.#effMass(a, b, pa, n);
      if (k <= 0) return;
      let lambda = -dot(rel, n) / k;
      if (j.maxDistanceOnly) lambda = Math.min(0, lambda);
      const J = mul(n, lambda);
      this.#impulse(a, pa, mul(J, -1));
      this.#impulse(b, pb, J);
      applied = Math.abs(lambda);
    } else {
      // Pin: the two anchors move together (each axis), and for "fixed" the angles too.
      for (let axis = 0; axis < (this.dimensions === 2 ? 2 : 3); axis++) {
        const n: V = [0, 0, 0];
        n[axis] = 1;
        const k = this.#effMass(a, b, pa, n);
        if (k <= 0) continue;
        const lambda = -dot(rel, n) / k;
        const J = mul(n, lambda);
        this.#impulse(a, pa, mul(J, -1));
        this.#impulse(b, pb, J);
        applied = Math.max(applied, Math.abs(lambda));
      }
      if (j.kind === "fixed" && this.dimensions === 2) {
        const ia = a?.type === "dynamic" ? a.invInertia : 0;
        const ib = b?.type === "dynamic" ? b.invInertia : 0;
        if (ia + ib > 0) {
          const w = (b?.angularVelocity ?? 0) - (a?.angularVelocity ?? 0);
          const lambda = -w / (ia + ib);
          if (a) a.angularVelocity -= lambda * ia;
          if (b) b.angularVelocity += lambda * ib;
        }
      }
    }
    if (j.breakForce > 0 && dt > 0 && applied / dt > j.breakForce) {
      this.joints.delete(j.id);
      this.#brokenJoints.push(j.id);
    }
  }

  #correctJoint(j: JointDef): void {
    const a = this.bodies.get(j.a);
    const b = this.bodies.get(j.b);
    const ia = a?.type === "dynamic" ? a.invMass : 0;
    const ib = b?.type === "dynamic" ? b.invMass : 0;
    if (ia + ib <= 0) return;
    const pa = this.#anchorA(j);
    const pb = this.#anchorB(j);
    const d = sub(pb, pa);
    let error: V;
    if (j.kind === "distance") {
      const l = len(d);
      if (l < 1e-9) return;
      error = mul(d, (l - j.distance) / l);
    } else error = d;
    const fix = mul(error, 0.5 / (ia + ib));
    if (a && ia > 0) a.position = this.#flat(add(a.position, mul(fix, ia)));
    if (b && ib > 0) b.position = this.#flat(sub(b.position, mul(fix, ib)));
  }

  // ----- internals: effectors and events -----

  #applyEffectors(dt: number): void {
    for (const e of this.effectors.values()) {
      const area = this.colliders.get(e.collider);
      if (!area) continue;
      const box = this.#aabb(area);
      const center = mul(add(box.min, box.max), 0.5);
      for (const body of this.bodies.values()) {
        if (body.type !== "dynamic") continue;
        const own = [...this.colliders.values()].filter((c) => c.body === body.id && !c.isTrigger);
        const inside = own.filter((c) => this.#collide(area, c) !== null);
        if (inside.length === 0) continue;
        if (e.kind === "area") body.velocity = add(body.velocity, mul(this.#flat(e.force), body.invMass * dt));
        else if (e.kind === "point") {
          const dir = norm(sub(body.position, center));
          body.velocity = add(body.velocity, mul(dir, e.magnitude * body.invMass * dt));
        } else {
          // Buoyancy: lift by the submerged part of the body's volume (area in 2D).
          for (const c of inside) {
            const cb = this.#aabb(c);
            const height = (cb.max[1] as number) - (cb.min[1] as number);
            const submerged = height > 0 ? clamp((e.surfaceLevel - (cb.min[1] as number)) / height, 0, 1) : 0;
            const lift = e.density * this.#area(c) * submerged * Math.abs(this.gravity[1]);
            body.velocity = add(body.velocity, [0, lift * body.invMass * dt, 0]);
          }
        }
        if (e.drag > 0) body.velocity = mul(body.velocity, 1 / (1 + e.drag * dt));
      }
    }
  }

  #events(manifolds: Manifold[], firstSpeed: Map<Manifold, number>): ContactEvent[] {
    const now = new Map<string, ContactEvent>();
    const events: ContactEvent[] = [];
    for (const m of manifolds) {
      const key = m.a.id < m.b.id ? `${m.a.id}|${m.b.id}` : `${m.b.id}|${m.a.id}`;
      const before = this.#touching.get(key);
      const e: ContactEvent = { kind: before ? "stay" : "enter", trigger: m.a.isTrigger || m.b.isTrigger, a: m.a, b: m.b, point: m.points[0] as V, normal: m.normal, relativeSpeed: before ? before.relativeSpeed : -(firstSpeed.get(m) ?? 0) };
      now.set(key, e);
      events.push(e);
    }
    for (const [key, e] of this.#touching) if (!now.has(key)) events.push({ ...e, kind: "exit" });
    this.#touching = now;
    return events;
  }
}
