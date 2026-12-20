// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

/** Keeps a Thing inside a rectangle: either clamps its position to the edge or destroys the Thing when it leaves. */
export class Bounds extends Component {
  minX = -10;
  maxX = 10;
  minY = -10;
  maxY = 10;
  /** "clamp" holds the Thing at the edge; "destroy" removes it once it is outside. */
  onExit: "clamp" | "destroy" = "clamp";
  transform: Address = { component: "transform" };

  update(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  onPose({ x, y }: Pose): void {
    const cx = Math.max(this.minX, Math.min(this.maxX, x));
    const cy = Math.max(this.minY, Math.min(this.maxY, y));
    if (cx === x && cy === y) return;
    if (this.onExit === "destroy") this.destroyThing();
    else this.send(this.transform, "setPosition", { x: cx, y: cy });
  }
}

export default Bounds;
