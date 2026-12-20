// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

/**
 * Cuts a hole in the navmesh where the Thing stands (Unity's NavMeshObstacle with carving), so agents walk
 * around it. It follows the Thing: when it moves farther than moveThreshold (or turns), the hole moves too.
 *
 * @tags navigation, unity
 */
export class NavObstacle extends Component {
  shape: "box" | "circle" = "box";
  /** Box width and depth (in the navmesh plane). */
  size: [number, number] = [1, 1];
  radius = 0.5;
  /** Carve the navmesh (off: agents only avoid it by their own steering, which here means not at all). */
  carve = true;
  moveThreshold = 0.1;
  /** "xz" (3D) or "xy" (2D), like the navmesh. */
  plane: "xz" | "xy" = "xz";
  navMesh: Address = { thing: "navmesh", component: "navmesh" };
  transform: Address = { component: "transform" };

  #last: [number, number, number] | null = null;

  update(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  destroy(): void {
    this.send(this.navMesh, "removeObstacle", { id: this.#id });
  }

  /** Change the shape or switch carving. */
  setProps(props: Partial<Pick<NavObstacle, "shape" | "size" | "radius" | "carve" | "moveThreshold">>): void {
    Object.assign(this, props);
    this.#last = null;
    if (!this.carve) this.send(this.navMesh, "removeObstacle", { id: this.#id });
  }

  /** From the transform: move the hole if the Thing moved. */
  onPose({ x, y, z, ry, rz }: Pose): void {
    if (!this.carve) return;
    const [a, b] = this.plane === "xz" ? [x, z] : [x, y];
    const rotation = this.plane === "xz" ? -ry : rz;
    const last = this.#last;
    if (last && Math.hypot(a - last[0], b - last[1]) < this.moveThreshold && Math.abs(rotation - last[2]) < 0.05) return;
    this.#last = [a, b, rotation];
    this.send(this.navMesh, "setObstacle", { id: this.#id, obstacle: { shape: this.shape, center: [a, b], size: this.size, radius: this.radius, rotation } });
  }

  get #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }
}

export default NavObstacle;
