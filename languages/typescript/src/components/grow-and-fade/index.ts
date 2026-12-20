// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/** Grows and fades the Thing's shapes over a duration, then destroys the Thing (explosions, flashes). */
export class GrowAndFade extends Component {
  duration = 0.45;
  fromScale = 0.3;
  toScale = 1.5;
  targets: Address[] = [{ component: "shape" }];

  #age = 0;

  update(dt: number): void {
    this.#age += dt;
    const t = Math.min(1, this.#age / this.duration);
    for (const target of this.targets) {
      this.send(target, "setLook", { scale: this.fromScale + (this.toScale - this.fromScale) * t, opacity: 1 - t });
    }
    if (t >= 1) this.destroyThing();
  }
}

export default GrowAndFade;
