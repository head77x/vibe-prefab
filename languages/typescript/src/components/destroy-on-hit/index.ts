// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";

/** Destroys its Thing when it is hit by one of the listed layers (a bullet that disappears on impact). */
export class DestroyOnHit extends Component {
  layers: string[] = [];

  onHit({ otherLayer }: { otherLayer: string }): void {
    if (this.layers.includes(otherLayer)) this.destroyThing();
  }
}

export default DestroyOnHit;
