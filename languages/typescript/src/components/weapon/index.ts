// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

/**
 * Fires projectiles: on fire({ dx, dy }) it spawns the prefab at each muzzle (an offset from the Thing's
 * position), overriding the projectile's transform position and velocity. The prefab needs components
 * keyed "transform" and "velocity". A cooldown limits the rate of fire.
 */
export class Weapon extends Component {
  prefab = "bullet";
  /** Projectile speed in units per second. */
  speed = 20;
  /** Seconds between shots. */
  cooldown = 0.2;
  /** Spawn offsets [x, y] from the Thing's position; one projectile per muzzle. */
  muzzles: [number, number][] = [[0, 0]];
  transform: Address = { component: "transform" };

  #wait = 0;

  update(dt: number): void {
    this.#wait = Math.max(0, this.#wait - dt);
  }

  fire({ dx = 0, dy = 1 }: { dx?: number; dy?: number }): void {
    if (this.#wait > 0) return;
    const length = Math.hypot(dx, dy);
    if (length === 0) return;
    this.#wait = this.cooldown;
    this.send(this.transform, "getPose", { reply: this.replyTo("onFirePose", { dx: dx / length, dy: dy / length }) });
  }

  onFirePose({ x, y, context }: Pose & { context: { dx: number; dy: number } }): void {
    for (const [mx, my] of this.muzzles) {
      this.spawn(this.prefab, {
        overrides: { transform: { x: x + mx, y: y + my }, velocity: { vx: context.dx * this.speed, vy: context.dy * this.speed } },
      });
    }
  }
}

export default Weapon;
