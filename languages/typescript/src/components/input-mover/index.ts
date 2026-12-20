// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Controls } from "../../interfaces/input.js";

/** Sets the Thing's Velocity from the input's move control every update. */
export class InputMover extends Component {
  /** Units per second at full stick. */
  speed = 10;
  input: Address = { thing: "input", component: "input" };
  velocity: Address = { component: "velocity" };

  update(): void {
    this.send(this.input, "read", { reply: this.replyTo("onControls") });
  }

  onControls({ controls }: { controls: Controls }): void {
    this.send(this.velocity, "set", { vx: controls.move.x * this.speed, vy: controls.move.y * this.speed });
  }
}

export default InputMover;
