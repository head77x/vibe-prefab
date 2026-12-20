// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

const fract = (v: number) => v - Math.floor(v);
const hash = (n: number) => fract(Math.sin(n * 12.9898 + 78.233) * 43758.5453);

/** A scrolling star background in several depth layers, drawn straight to the renderer (no Thing per star). */
export class Starfield extends Component {
  count = 60;
  /** Area the stars cover, centered on (0, 0). */
  width = 27;
  height = 30;
  /** Scroll speed (units per second) of each depth layer, near to far. */
  speeds: number[] = [1.2, 2.8, 4.4];
  color = "#c8d4ff";
  emissive = "#5a6a99";
  renderer: Address = { thing: "screen", component: "renderer" };

  #time = 0;

  update(dt: number): void {
    this.#time += dt;
    const layers = Math.max(1, this.speeds.length);
    for (let i = 0; i < this.count; i++) {
      const layer = i % layers;
      const speed = this.speeds[layer] ?? 1;
      const y = this.height / 2 - fract(hash(i + 0.5) + (this.#time * speed) / this.height) * this.height;
      this.send(this.renderer, "submit", {
        object: {
          id: `${this.thingId}/star-${i}`,
          shape: "box",
          size: [0.08, 0.08 + layer * 0.12, 0.08],
          color: this.color,
          emissive: this.emissive,
          position: [(hash(i + 100.5) - 0.5) * this.width, y, -2 - layer * 2.5],
          opacity: Math.min(1, 0.45 + layer * 0.2),
        },
      });
    }
  }
}

export default Starfield;
