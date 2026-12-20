// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/** Swings the Thing side to side (or up and down) by setting one velocity axis to amplitude * cos(age * frequency). */
export class SineMotion extends Component {
  axis: "x" | "y" = "x";
  /** Peak speed in units per second. */
  amplitude = 4;
  /** Radians per second. */
  frequency = 2;
  velocity: Address = { component: "velocity" };

  #age = 0;

  update(dt: number): void {
    this.#age += dt;
    const speed = Math.cos(this.#age * this.frequency) * this.amplitude;
    this.send(this.velocity, "set", this.axis === "x" ? { vx: speed } : { vy: speed });
  }
}

export default SineMotion;
