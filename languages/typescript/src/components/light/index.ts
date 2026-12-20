// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/** Adds a light to the renderer at start and removes it at destroy. */
export class Light extends Component {
  kind: "ambient" | "directional" = "directional";
  color = "#ffffff";
  intensity = 1;
  /** Direction source for directional lights. */
  position: [number, number, number] = [0, 0, 10];
  renderer: Address = { thing: "screen", component: "renderer" };

  start(): void {
    const light =
      this.kind === "ambient"
        ? { kind: "ambient", color: this.color, intensity: this.intensity }
        : { kind: "directional", color: this.color, intensity: this.intensity, position: this.position };
    this.send(this.renderer, "setLight", { id: this.#id(), light });
  }

  destroy(): void {
    this.send(this.renderer, "removeLight", { id: this.#id() });
  }

  #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }
}

export default Light;
