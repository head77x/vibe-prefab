// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/** Moves the Thing's Transform by a constant velocity (units per second) every update. */
export class Velocity extends Component {
  vx = 0;
  vy = 0;
  vz = 0;
  /** The Transform to move. */
  transform: Address = { component: "transform" };

  update(dt: number): void {
    if (dt === 0 || (this.vx === 0 && this.vy === 0 && this.vz === 0)) return;
    this.send(this.transform, "moveBy", { dx: this.vx * dt, dy: this.vy * dt, dz: this.vz * dt });
  }

  set({ vx = this.vx, vy = this.vy, vz = this.vz }: { vx?: number; vy?: number; vz?: number }): void {
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
  }
}

export default Velocity;
