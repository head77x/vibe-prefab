// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/renderer.js";
import type { Pose } from "../transform/index.js";

/**
 * Draws a line through points (Unity's LineRenderer), or the path the Thing just moved along (its
 * TrailRenderer, with trail on): the trail keeps positions for trailTime seconds, adding one each time the
 * Thing moves minVertexDistance. Points are in world space, or relative to the Thing with useWorldSpace off.
 *
 * @tags rendering, unity
 */
export class LineRenderer extends Component {
  points: Vec3[] = [];
  useWorldSpace = true;
  /** Join the last point back to the first (Loop). */
  loop = false;
  width = 0.1;
  color = "#ffffff";
  emissive = "#000000";
  opacity = 1;
  unlit = true;
  /** Follow the Thing's motion instead of drawing points (TrailRenderer). */
  trail = false;
  /** How long a trail point lasts, in seconds (Time). */
  trailTime = 1;
  /** Distance the Thing moves before the trail adds a point. */
  minVertexDistance = 0.1;
  renderer: Address = { thing: "screen", component: "renderer" };
  transform: Address = { component: "transform" };

  #trail: { p: Vec3; t: number }[] = [];
  #time = 0;

  update(dt: number): void {
    this.#time += dt;
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  setPoints({ points }: { points: Vec3[] }): void {
    this.points = points.map((p) => [...p] as Vec3);
  }

  /** Move one point (SetPosition). */
  setPosition({ index, position }: { index: number; position: Vec3 }): void {
    if (index >= 0 && index < this.points.length) this.points[index] = [...position];
  }

  /** Forget the trail so far (TrailRenderer.Clear). */
  clearTrail(): void {
    this.#trail = [];
  }

  setLook({ color = this.color, width = this.width, opacity = this.opacity }: { color?: string; width?: number; opacity?: number }): void {
    Object.assign(this, { color, width, opacity });
  }

  /** From the transform: draw. */
  onPose(pose: Pose): void {
    const here: Vec3 = [pose.x, pose.y, pose.z];
    let points: Vec3[];
    if (this.trail) {
      const last = this.#trail.at(-1)?.p;
      if (!last || Math.hypot(here[0] - last[0], here[1] - last[1], here[2] - last[2]) >= this.minVertexDistance) this.#trail.push({ p: here, t: this.#time });
      this.#trail = this.#trail.filter((e) => this.#time - e.t <= this.trailTime);
      points = [...this.#trail.map((e) => e.p), here];
    } else {
      points = this.points.map((p) => (this.useWorldSpace ? [...p] : [p[0] + pose.x, p[1] + pose.y, p[2] + pose.z]) as Vec3);
      if (this.loop && points.length > 2) points.push([...(points[0] as Vec3)]);
    }
    if (points.length < 2) return;
    this.send(this.renderer, "submit", {
      object: { id: `${this.thingId}/${this.componentKey}`, shape: "line", size: [1, 1, 1], position: [0, 0, 0], points, width: this.width, color: this.color, emissive: this.emissive, opacity: this.opacity, ...(this.unlit ? { unlit: true } : {}) },
    });
  }
}

export default LineRenderer;
