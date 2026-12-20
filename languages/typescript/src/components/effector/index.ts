// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";

/**
 * Pushes bodies inside this Thing's trigger collider (Unity's AreaEffector2D, PointEffector2D, and
 * BuoyancyEffector2D, and wind zones): "area" adds a steady force, "point" pushes away from (positive
 * magnitude) or pulls toward (negative) the center, and "buoyancy" floats bodies up to surfaceLevel by the
 * fluid's density. drag slows bodies inside the area.
 *
 * @tags physics, unity
 */
export class Effector extends Component {
  kind: "area" | "point" | "buoyancy" = "area";
  /** area: the force. */
  force: Vec3 = [0, 10, 0];
  /** point: push (+) or pull (−) strength. */
  magnitude = 10;
  /** buoyancy: the fluid surface height (world y) and density. */
  surfaceLevel = 0;
  density = 1;
  /** Extra drag inside the area (Linear Drag). */
  drag = 0;
  /** The trigger collider component on this Thing that marks the area. */
  collider = "collider";
  world: Address = { thing: "physics", component: "world" };

  start(): void {
    this.#register();
  }

  destroy(): void {
    this.send(this.world, "removeEffector", { id: this.#id() });
  }

  /** Change the effector (any of kind, force, magnitude, surfaceLevel, density, drag). */
  setProps(props: Partial<Pick<Effector, "kind" | "force" | "magnitude" | "surfaceLevel" | "density" | "drag">>): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.#register();
  }

  #register(): void {
    const effector = { id: this.#id(), collider: `${this.thingId}/${this.collider}`, kind: this.kind, force: this.force, magnitude: this.magnitude, surfaceLevel: this.surfaceLevel, density: this.density, drag: this.drag };
    this.send(this.world, "setEffector", { effector });
  }

  #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }
}

export default Effector;
