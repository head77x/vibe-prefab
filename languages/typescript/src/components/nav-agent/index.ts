// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import type { Pose } from "../transform/index.js";

/**
 * Walks the Thing to a destination over a navmesh (Unity's NavMeshAgent): it asks the navmesh for a path,
 * follows its corners at speed with acceleration, turns to face where it goes, keeps to the ground height,
 * steps aside from nearby agents (avoidance), and asks for a new path now and then so moving obstacles are
 * walked around. It stops within stoppingDistance and calls onArrived.
 *
 * @tags navigation, unity
 */
export class NavAgent extends Component {
  speed = 3.5;
  acceleration = 8;
  /** Degrees per second it turns. */
  angularSpeed = 360;
  stoppingDistance = 0.2;
  radius = 0.4;
  /** Height of the Thing's position above the ground. */
  baseOffset = 0;
  /** Seconds between new paths while walking. */
  repathInterval = 0.5;
  /** How hard it steps aside from other agents (0: never). */
  avoidance = 1;
  /** Where to go at start (null: stand). */
  destination: Vec3 | null = null;
  /** Called onArrived({ sender, position }) when it reaches its destination. */
  onArrived: Handler | null = null;
  navMesh: Address = { thing: "navmesh", component: "navmesh" };
  transform: Address = { component: "transform" };

  #path: Vec3[] = [];
  #corner = 0;
  #velocity: Vec3 = [0, 0, 0];
  #position: Vec3 | null = null;
  #heading = 0;
  #stopped = false;
  #pending = false;
  #repath = 0;
  #partial = false;
  #avoid: [number, number] = [0, 0];
  #others: [number, number][] = [];
  #ground: number | null = null;
  #plane: "xz" | "xy" = "xz";
  #dt = 0;
  #request = 0;

  update(dt: number): void {
    this.#dt = dt;
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  destroy(): void {
    this.send(this.navMesh, "removeAgent", { id: this.thingId });
  }

  /** Go somewhere (SetDestination). */
  setDestination({ position }: { position: Vec3 }): void {
    this.destination = [...position];
    this.#stopped = false;
    this.#path = [];
    this.#repath = 0;
  }

  /** Stop where it is (isStopped = true), or go on (resume). */
  stop(): void {
    this.#stopped = true;
    this.#velocity = [0, 0, 0];
  }
  resume(): void {
    this.#stopped = false;
  }

  /** Jump to a point without walking (Warp). */
  warp({ position }: { position: Vec3 }): void {
    this.#position = [...position];
    this.#path = [];
    this.#repath = 0;
    this.#apply();
  }

  /** Change speed, acceleration, stopping distance, avoidance… */
  setProps(props: Partial<Pick<NavAgent, "speed" | "acceleration" | "angularSpeed" | "stoppingDistance" | "radius" | "baseOffset" | "repathInterval" | "avoidance">>): void {
    Object.assign(this, props);
  }

  /**
   * Answer the agent's state.
   * @replies hasPath: boolean - It has a path to follow.
   * @replies pathPending: boolean - A path was asked for and has not come yet.
   * @replies isStopped: boolean - Stopped.
   * @replies remainingDistance: number - Distance left along the path.
   * @replies velocity: Vec3 - Current velocity.
   * @replies destination: Vec3 - Where it goes (or null).
   * @replies partial: boolean - The path stops short of the destination.
   * @replies path: Vec3[] - The corners left.
   */
  getState({ reply }: { reply?: Reply }): void {
    const left = this.#remaining();
    this.reply(reply, { hasPath: this.#path.length > 0, pathPending: this.#pending, isStopped: this.#stopped, remainingDistance: left, velocity: [...this.#velocity], destination: this.destination, partial: this.#partial, path: this.#path.slice(this.#corner) });
  }

  /** From the transform: walk one step. */
  onPose(pose: Pose): void {
    if (!this.#position) {
      this.#position = [pose.x, pose.y, pose.z];
      this.#heading = pose.ry;
    }
    const dt = this.#dt;
    this.send(this.navMesh, "reportAgent", { id: this.thingId, position: this.#position, radius: this.radius, reply: this.replyTo("onNeighbors") });
    if (!this.destination || this.#stopped) return;
    this.#repath -= dt;
    if (this.#repath <= 0 && !this.#pending) {
      this.#repath = this.repathInterval;
      this.#pending = true;
      this.#request += 1;
      this.send(this.navMesh, "findPath", { from: this.#position, to: this.destination, reply: this.replyTo("onPath", this.#request) });
    }
    if (this.#path.length === 0) return;
    this.#walk(dt);
  }

  /** From the navmesh: the path. */
  onPath({ found, path, partial, plane, context }: { found: boolean; path: Vec3[]; partial: boolean; plane?: "xz" | "xy"; context?: number }): void {
    if (context !== this.#request) return;
    this.#pending = false;
    if (plane) this.#plane = plane;
    if (!found || path.length < 2) {
      this.#path = [];
      return;
    }
    this.#path = path;
    this.#partial = partial;
    this.#corner = 1;
  }

  /** From the navmesh: agents nearby (to step aside from) and the ground height here. */
  onNeighbors({ neighbors, ground, plane }: { neighbors: { position: Vec3; radius: number }[]; ground: number | null; plane?: "xz" | "xy" }): void {
    this.#ground = ground;
    if (plane) this.#plane = plane;
    const me = this.#position;
    if (!me) return;
    const [ma, mb] = this.#planar(me);
    let [pa, pb] = [0, 0];
    this.#others = neighbors.map((n) => this.#planar(n.position));
    for (const n of neighbors) {
      const [na, nb] = this.#planar(n.position);
      const [da, db] = [ma - na, mb - nb];
      const d = Math.hypot(da, db);
      const gap = this.radius + n.radius + 0.3;
      if (d < 1e-6 || d >= gap) continue;
      pa += (da / d) * (gap - d) / gap;
      pb += (db / d) * (gap - d) / gap;
    }
    this.#avoid = [pa, pb];
  }

  #planar(p: Vec3): [number, number] {
    return this.#plane === "xz" ? [p[0], p[2]] : [p[0], p[1]];
  }

  #remaining(): number {
    if (!this.#position || this.#path.length === 0) return 0;
    let d = 0;
    let from = this.#position;
    for (let i = this.#corner; i < this.#path.length; i++) {
      const to = this.#path[i] as Vec3;
      const [a0, b0] = this.#planar(from);
      const [a1, b1] = this.#planar(to);
      d += Math.hypot(a1 - a0, b1 - b0);
      from = to;
    }
    return d;
  }

  #walk(dt: number): void {
    const pos = this.#position as Vec3;
    const left = this.#remaining();
    if (left <= this.stoppingDistance) {
      this.#velocity = [0, 0, 0];
      this.#path = [];
      const arrived = this.destination;
      this.destination = null;
      if (arrived) fire((to, a, p) => this.send(to, a, p), this.onArrived, "onArrived", { sender: this.thingId, position: [...pos], partial: this.#partial });
      return;
    }
    let target = this.#path[this.#corner] as Vec3;
    const [pa, pb] = this.#planar(pos);
    let [ta, tb] = this.#planar(target);
    while (Math.hypot(ta - pa, tb - pb) < Math.max(0.15, this.speed * dt) && this.#corner < this.#path.length - 1) {
      this.#corner += 1;
      target = this.#path[this.#corner] as Vec3;
      [ta, tb] = this.#planar(target);
    }
    const dist = Math.hypot(ta - pa, tb - pb);
    // Slow down when arriving (so it does not overshoot), and accelerate toward the wanted velocity.
    const want = Math.min(this.speed, Math.sqrt(2 * this.acceleration * Math.max(0, left - this.stoppingDistance * 0.5)));
    const dir: [number, number] = dist > 1e-6 ? [(ta - pa) / dist, (tb - pb) / dist] : [0, 0];
    // Avoidance: keep apart from agents too close, and step to the right of agents just ahead.
    let [sa, sb] = this.#avoid;
    for (const [oa, ob] of this.#others) {
      const [da, db] = [oa - pa, ob - pb];
      const d = Math.hypot(da, db);
      if (d < 1e-6 || d > 2.5 || da * dir[0] + db * dir[1] < 0.3 * d) continue;
      const k = (1 - d / 2.5) * 0.8;
      sa += dir[1] * k;
      sb -= dir[0] * k;
    }
    const wanted: [number, number] = [dir[0] * want + sa * this.avoidance * this.speed, dir[1] * want + sb * this.avoidance * this.speed];
    const [va, vb] = this.#planar(this.#velocity);
    const [ca, cb] = [wanted[0] - va, wanted[1] - vb];
    const change = Math.hypot(ca, cb);
    const maxChange = this.acceleration * dt;
    const k = change > maxChange ? maxChange / change : 1;
    const [na, nb] = [va + ca * k, vb + cb * k];
    const step = Math.min(Math.hypot(na, nb) * dt, dist + this.speed * dt);
    const speedNow = Math.hypot(na, nb);
    const [ma, mb] = speedNow > 1e-6 ? [pa + (na / speedNow) * step, pb + (nb / speedNow) * step] : [pa, pb];
    // Turn toward the motion, at most angularSpeed.
    if (speedNow > 0.05) {
      const goal = this.#plane === "xz" ? Math.atan2(na, nb) : Math.atan2(nb, na);
      let diff = goal - this.#heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const turn = (this.angularSpeed * Math.PI * dt) / 180;
      this.#heading += Math.max(-turn, Math.min(turn, diff));
    }
    if (this.#plane === "xz") {
      const ground = this.#ground ?? pos[1] - this.baseOffset;
      this.#position = [ma, ground + this.baseOffset, mb];
      this.#velocity = [na, 0, nb];
    } else {
      this.#position = [ma, mb, pos[2]];
      this.#velocity = [na, nb, 0];
    }
    this.#apply();
  }

  #apply(): void {
    const p = this.#position as Vec3;
    this.send(this.transform, "setPosition", { x: p[0], y: p[1], z: p[2] });
    if (this.#plane === "xz") this.send(this.transform, "setRotation", { ry: this.#heading });
    else this.send(this.transform, "setRotation", { rz: this.#heading });
  }
}

export default NavAgent;
