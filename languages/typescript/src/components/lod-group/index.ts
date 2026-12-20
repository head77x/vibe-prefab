// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

/**
 * Shows a simpler look the farther the camera is (Unity's LODGroup). Each level names the renderers on
 * this Thing (component keys, such as "high" and "low") shown while the camera is closer than its distance;
 * beyond the last level the Thing is culled when cull is on, or keeps the last level.
 *
 * @tags rendering, unity
 */
export class LodGroup extends Component {
  /** From nearest to farthest: the renderer keys shown, up to a camera distance. */
  levels: { distance: number; renderers: string[] }[] = [];
  /** Hide everything beyond the last level. */
  cull = true;
  camera: Address = { thing: "camera", component: "camera" };
  transform: Address = { component: "transform" };

  #level = -2;
  #pose: Pose | null = null;

  update(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
    this.send(this.camera, "getView", { reply: this.replyTo("onView") });
  }

  /** Force a level (−1: let the distance decide). */
  forceLevel({ level }: { level: number }): void {
    this.#show(level);
  }

  /** From the transform. */
  onPose(pose: Pose): void {
    this.#pose = pose;
  }

  /** From the camera: choose the level by distance. */
  onView({ position }: { position: [number, number, number] }): void {
    if (!this.#pose) return;
    const d = Math.hypot(position[0] - this.#pose.x, position[1] - this.#pose.y, position[2] - this.#pose.z);
    const index = this.levels.findIndex((l) => d < l.distance);
    this.#show(index >= 0 ? index : this.cull ? -1 : this.levels.length - 1);
  }

  #show(level: number): void {
    if (level === this.#level) return;
    this.#level = level;
    const all = new Set(this.levels.flatMap((l) => l.renderers));
    const shown = new Set(this.levels[level]?.renderers ?? []);
    for (const key of all) this.send({ component: key }, "setVisible", { visible: shown.has(key) });
  }
}

export default LodGroup;
