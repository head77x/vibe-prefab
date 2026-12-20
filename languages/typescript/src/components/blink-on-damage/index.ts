// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/** Blinks the Thing's shapes while it is invincible after damage. */
export class BlinkOnDamage extends Component {
  /** Shape renderers to blink. */
  targets: Address[] = [{ component: "shape" }];
  /** Blinks per second. */
  rate = 12;
  /** Opacity during the dim half of a blink. */
  dimOpacity = 0.3;

  #left = 0;
  #dim = false;

  update(dt: number): void {
    if (this.#left <= 0) return;
    this.#left = Math.max(0, this.#left - dt);
    const dim = this.#left > 0 && Math.floor(this.#left * this.rate) % 2 === 0;
    if (dim !== this.#dim) {
      this.#dim = dim;
      for (const target of this.targets) this.send(target, "setLook", { opacity: dim ? this.dimOpacity : 1 });
    }
  }

  onDamaged({ invincible }: { invincible: number }): void {
    this.#left = invincible;
  }
}

export default BlinkOnDamage;
