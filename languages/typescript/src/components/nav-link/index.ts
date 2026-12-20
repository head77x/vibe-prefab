// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";
import type { Pose } from "../transform/index.js";

/**
 * Joins two places the navmesh does not connect (Unity's OffMeshLink / NavMeshLink): a jump over a gap, a
 * ladder, a bridge. Its ends (from, to) are offsets from the Thing; agents path through it, both ways when
 * bidirectional, at its cost times the distance.
 *
 * @tags navigation, unity
 */
export class NavLink extends Component {
  /** The ends, relative to the Thing (startPoint / endPoint; `start` is a reserved name). */
  from: Vec3 = [0, 0, -1];
  to: Vec3 = [0, 0, 1];
  bidirectional = true;
  costModifier = 1;
  /** Agents may use it now (activated). */
  activated = true;
  navMesh: Address = { thing: "navmesh", component: "navmesh" };
  transform: Address = { component: "transform" };

  #key = "";

  update(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  destroy(): void {
    this.send(this.navMesh, "removeLink", { id: this.#id });
  }

  /** Switch the link on or off, or move its ends. */
  setProps(props: Partial<Pick<NavLink, "from" | "to" | "bidirectional" | "costModifier" | "activated">>): void {
    Object.assign(this, props);
    this.#key = "";
    if (!this.activated) this.send(this.navMesh, "removeLink", { id: this.#id });
  }

  /** From the transform: register the ends where the Thing is. */
  onPose({ x, y, z }: Pose): void {
    if (!this.activated) return;
    const link = { start: [x + this.from[0], y + this.from[1], z + this.from[2]], end: [x + this.to[0], y + this.to[1], z + this.to[2]], bidirectional: this.bidirectional, cost: this.costModifier };
    const key = JSON.stringify(link);
    if (key === this.#key) return;
    this.#key = key;
    this.send(this.navMesh, "setLink", { id: this.#id, link });
  }

  get #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }
}

export default NavLink;
