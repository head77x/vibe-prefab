// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/renderer.js";
import type { Pose } from "../transform/index.js";

/**
 * Wind (Unity's WindZone): directional wind blows everywhere along `direction`; spherical wind blows
 * outward from the Thing, fading to nothing at radius. Its strength is main plus turbulence (gusts that
 * wander), pulsing by pulseMagnitude at pulseFrequency. Terrains (grass and trees) and particle systems
 * ask it how hard it blows where they are.
 *
 * @tags physics, rendering, unity
 */
export class WindZone extends Component {
  mode: "directional" | "spherical" = "directional";
  /** Where directional wind blows (normalized). */
  direction: Vec3 = [1, 0, 0];
  /** Reach of spherical wind. */
  radius = 20;
  main = 1;
  turbulence = 0.5;
  pulseMagnitude = 0.5;
  /** Pulses per second. */
  pulseFrequency = 0.25;
  transform: Address = { component: "transform" };

  #time = 0;
  #position: Vec3 = [0, 0, 0];

  update(dt: number): void {
    this.#time += dt;
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  /** From the transform: where spherical wind comes from. */
  onPose({ x, y, z }: Pose): void {
    this.#position = [x, y, z];
  }

  /** Change the wind (a gust: raise main for a while). */
  setProps(props: Partial<Pick<WindZone, "mode" | "direction" | "radius" | "main" | "turbulence" | "pulseMagnitude" | "pulseFrequency">>): void {
    Object.assign(this, props);
  }

  /**
   * How the wind pushes at a point now.
   * @replies force: Vec3 - Wind (direction times strength).
   * @replies strength: number - Its size.
   */
  getWind({ position, reply }: { position?: Vec3; reply?: Reply }): void {
    const t = this.#time;
    // Turbulence: a smooth wander from a few sines, between −1 and 1.
    const wander = (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1.7) * 0.6 + Math.sin(t * 5.3 + 4.1) * 0.3) / 1.9;
    const pulse = 1 + this.pulseMagnitude * Math.sin(2 * Math.PI * this.pulseFrequency * t);
    let strength = Math.max(0, (this.main + this.turbulence * wander) * pulse);
    let dir = this.direction;
    if (this.mode === "spherical") {
      const p = position ?? this.#position;
      const d: Vec3 = [p[0] - this.#position[0], p[1] - this.#position[1], p[2] - this.#position[2]];
      const dist = Math.hypot(...d);
      strength *= Math.max(0, 1 - dist / Math.max(1e-6, this.radius));
      dir = dist > 1e-6 ? [d[0] / dist, d[1] / dist, d[2] / dist] : [0, 0, 0];
    } else {
      const l = Math.hypot(...dir) || 1;
      dir = [dir[0] / l, dir[1] / l, dir[2] / l];
    }
    this.reply(reply, { force: [dir[0] * strength, dir[1] * strength, dir[2] * strength], strength });
  }
}

export default WindZone;
