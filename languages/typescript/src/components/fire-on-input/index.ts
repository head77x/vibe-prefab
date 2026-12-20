// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Controls } from "../../interfaces/input.js";

/** Fires the Thing's Weapon in a fixed direction while the input's fire control is held. */
export class FireOnInput extends Component {
  input: Address = { thing: "input", component: "input" };
  weapon: Address = { component: "weapon" };
  /** Firing direction [x, y]. */
  direction: [number, number] = [0, 1];

  update(): void {
    this.send(this.input, "read", { reply: this.replyTo("onControls") });
  }

  onControls({ controls }: { controls: Controls }): void {
    if (controls.fire) this.send(this.weapon, "fire", { dx: this.direction[0], dy: this.direction[1] });
  }
}

export default FireOnInput;
