// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/** Rotates the Thing's Transform at a constant speed (radians per second around x, y, z). */
export class Spin extends Component {
  speed: [number, number, number] = [0, 0, 1];
  transform: Address = { component: "transform" };

  update(dt: number): void {
    if (dt === 0) return;
    const [rx, ry, rz] = this.speed;
    this.send(this.transform, "rotateBy", { rx: rx * dt, ry: ry * dt, rz: rz * dt });
  }
}

export default Spin;
