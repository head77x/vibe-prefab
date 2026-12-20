// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";
import { type BodyDef, type ColliderDef, type EffectorDef, type JointDef, PhysicsEngine } from "./engine.js";

/**
 * The physics world (Unity's Physics / Physics2D settings and simulation). Implements physics with a small
 * built-in engine: in 2D, circles, rotated boxes, capsules, and convex polygons that also spin; in 3D,
 * spheres, axis-aligned boxes, and vertical capsules that move without spinning. It steps on a fixed time
 * step (fixedDeltaTime) in its update, at most maxSubSteps times per update, then sends each body its
 * state and each collider its contacts. pairs is the layer collision matrix: only listed layer pairs meet
 * (empty: every layer meets every layer).
 *
 * @implements physics
 * @tags physics, unity
 */
export class PhysicsWorld extends Component {
  dimensions: 2 | 3 = 2;
  /** Acceleration of gravity (Physics.gravity). */
  gravity: Vec3 = [0, -9.81, 0];
  /** Seconds per physics step (Time.fixedDeltaTime). */
  fixedDeltaTime = 1 / 60;
  maxSubSteps = 5;
  /** Solver iterations per step (more is stiffer and slower). */
  iterations = 8;
  /** Layer pairs that collide, such as [["player", "enemy"]]; empty means all. */
  pairs: [string, string][] = [];

  readonly #engine = new PhysicsEngine();
  readonly #colliderTo = new Map<string, ResolvedAddress>();
  readonly #bodyTo = new Map<string, ResolvedAddress>();
  readonly #jointTo = new Map<string, ResolvedAddress>();
  #time = 0;

  start(): void {
    this.#configure();
  }

  update(dt: number): void {
    this.#time += dt;
    const latest = new Map<string, { to: ResolvedAddress; payload: Record<string, unknown> }>();
    let steps = 0;
    while (this.#time >= this.fixedDeltaTime && steps < this.maxSubSteps) {
      this.#time -= this.fixedDeltaTime;
      steps += 1;
      const { events, brokenJoints } = this.#engine.step(this.fixedDeltaTime);
      for (const e of events) {
        // One message per collider pair and side per update: an enter wins over the stays after it.
        for (const [self, other, sign] of [[e.a, e.b, 1], [e.b, e.a, -1]] as const) {
          const to = this.#colliderTo.get(self.id);
          if (!to) continue;
          const key = `${self.id}|${other.id}`;
          const before = latest.get(key);
          if (before && before.payload.kind === "enter" && e.kind === "stay") continue;
          if (before && before.payload.kind === "enter" && e.kind === "exit") {
            latest.delete(key);
            continue;
          }
          latest.set(key, { to, payload: { kind: e.kind, trigger: e.trigger, other: other.thing, otherLayer: other.layer, point: e.point, normal: e.normal.map((n) => n * sign), relativeSpeed: e.relativeSpeed } });
        }
      }
      for (const id of brokenJoints) {
        const to = this.#jointTo.get(id);
        if (to) this.send(to, "onBreak", { id });
        this.#jointTo.delete(id);
      }
    }
    if (steps === this.maxSubSteps) this.#time = 0; // too far behind: drop the rest instead of spiraling
    if (steps === 0) return;
    for (const [id, to] of this.#bodyTo) {
      const state = this.#engine.state(id);
      if (state && this.#engine.bodies.get(id)?.type !== "static") this.send(to, "onBodyState", state);
    }
    for (const { to, payload } of latest.values()) this.send(to, "onContact", payload);
  }

  setCollider({ collider, to }: { collider: ColliderDef; to: ResolvedAddress }): void {
    this.#engine.setCollider(collider);
    this.#colliderTo.set(collider.id, to);
  }

  removeCollider({ id }: { id: string }): void {
    this.#engine.removeCollider(id);
    this.#colliderTo.delete(id);
  }

  setBody({ body, to }: { body: BodyDef; to: ResolvedAddress }): void {
    this.#engine.setBody(body);
    this.#bodyTo.set(body.id, to);
  }

  removeBody({ id }: { id: string }): void {
    this.#engine.removeBody(id);
    this.#bodyTo.delete(id);
  }

  addForce({ id, force, mode = "force", point }: { id: string; force: Vec3; mode?: "force" | "impulse" | "acceleration" | "velocityChange"; point?: Vec3 }): void {
    this.#engine.addForce(id, force, mode, point);
  }

  addTorque({ id, torque, mode = "force" }: { id: string; torque: number; mode?: "force" | "impulse" }): void {
    this.#engine.addTorque(id, torque, mode);
  }

  teleport({ id, position, rotation, velocity }: { id: string; position?: Vec3; rotation?: number; velocity?: Vec3 }): void {
    this.#engine.teleport(id, position, rotation, velocity);
  }

  setJoint({ joint, to }: { joint: JointDef; to?: ResolvedAddress }): void {
    this.#engine.setJoint(joint);
    if (to) this.#jointTo.set(joint.id, to);
  }

  removeJoint({ id }: { id: string }): void {
    this.#engine.removeJoint(id);
    this.#jointTo.delete(id);
  }

  setEffector({ effector }: { effector: EffectorDef }): void {
    this.#engine.setEffector(effector);
  }

  removeEffector({ id }: { id: string }): void {
    this.#engine.removeEffector(id);
  }

  setGravity({ gravity }: { gravity: Vec3 }): void {
    this.gravity = [...gravity];
    this.#configure();
  }

  /**
   * Cast a ray (Physics.Raycast / RaycastAll).
   * @replies hit: boolean - Something was hit.
   * @replies thing: string - The nearest hit Thing.
   * @replies point: Vec3 - Where.
   * @replies normal: Vec3 - The surface normal there.
   * @replies distance: number - How far along the ray.
   * @replies hits: { thing: string; point: Vec3; normal: Vec3; distance: number }[] - Every hit, nearest first (with all).
   */
  raycast({ origin, direction, maxDistance = 1000, layers = [], all = false, reply }: { origin: Vec3; direction: Vec3; maxDistance?: number; layers?: string[]; all?: boolean; reply?: Reply }): void {
    const hits = this.#engine.raycast(origin, direction, maxDistance, layers).map((h) => ({ thing: h.collider.thing, layer: h.collider.layer, point: h.point, normal: h.normal, distance: h.distance }));
    const first = hits[0];
    this.reply(reply, { hit: !!first, ...(first ?? {}), ...(all ? { hits } : {}) });
  }

  /**
   * Things whose colliders touch a circle or sphere (Physics.OverlapSphere / OverlapCircle).
   * @replies things: string[] - The Things.
   */
  overlap({ center, radius, layers = [], reply }: { center: Vec3; radius: number; layers?: string[]; reply?: Reply }): void {
    this.reply(reply, { things: [...new Set(this.#engine.overlap(center, radius, layers).map((c) => c.thing))] });
  }

  /**
   * Move a kinematic body, sliding along colliders (CharacterController.Move).
   * @replies position: Vec3 - Where it ended.
   * @replies grounded: boolean - Standing on something.
   * @replies ceiling: boolean - Bumped something above.
   * @replies hits: string[] - Things it touched.
   */
  moveCharacter({ id, delta, stepOffset = 0, reply }: { id: string; delta: Vec3; stepOffset?: number; reply?: Reply }): void {
    this.reply(reply, this.#engine.moveCharacter(id, delta, stepOffset));
  }

  /**
   * Answer a body's state.
   * @replies position: Vec3 - Position.
   * @replies rotation: number - Rotation (2D).
   * @replies velocity: Vec3 - Velocity.
   * @replies angularVelocity: number - Spin (2D).
   */
  getBody({ id, reply }: { id: string; reply?: Reply }): void {
    const state = this.#engine.state(id);
    this.reply(reply, state ?? { error: `no body "${id}"` });
  }

  #configure(): void {
    Object.assign(this.#engine, { dimensions: this.dimensions, gravity: [...this.gravity], iterations: this.iterations, pairs: this.pairs.map((p) => [...p]) });
  }
}

export default PhysicsWorld;
