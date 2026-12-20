// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

type V = [number, number, number];

/** Rotate a vector by Euler XYZ angles (radians). */
function rotate(v: V, [rx, ry, rz]: V): V {
  let [x, y, z] = v;
  [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
  [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
  [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
  return [x, y, z];
}

/**
 * Keeps the Thing's transform tied to other Things (Unity's constraints, as one component with a kind):
 * "position" (PositionConstraint: the weighted average of the sources' positions, plus offset), "rotation"
 * (RotationConstraint), "parent" (ParentConstraint: follows a source as if it were its child, offset in the
 * source's frame), and "lookAt" (LookAtConstraint / AimConstraint: turns to face the sources; in 2D it turns
 * about z so +x points at them). axes picks which of x, y, z are set. weight blends with the Thing's own pose.
 *
 * @tags animation, unity
 */
export class Constraint extends Component {
  kind: "position" | "rotation" | "parent" | "lookAt" = "lookAt";
  /** The Things followed, with their weights. */
  sources: { thing: string; weight?: number }[] = [];
  /** How much the constraint wins over the Thing's own pose (0–1). */
  weight = 1;
  /** Position offset (position, parent) and rotation offset in radians (rotation, parent, lookAt). */
  offset: V = [0, 0, 0];
  rotationOffset: V = [0, 0, 0];
  /** Which axes are set (Constraint Settings: Freeze axes). */
  axes: [boolean, boolean, boolean] = [true, true, true];
  /** lookAt: "3d" turns with x / y rotation to face along +z; "2d" turns about z to face along +x. */
  plane: "3d" | "2d" = "3d";
  transform: Address = { component: "transform" };

  #poses = new Map<string, Pose>();
  #own: Pose | null = null;
  #waiting = 0;

  update(): void {
    if (this.sources.length === 0) return;
    this.#poses.clear();
    this.#own = null;
    this.#waiting = this.sources.length + 1;
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose", "self") });
    for (const s of this.sources) this.send({ thing: s.thing, component: "transform" }, "getPose", { reply: this.replyTo("onPose", s.thing) });
  }

  setSources({ sources }: { sources: { thing: string; weight?: number }[] }): void {
    this.sources = sources.map((s) => ({ ...s }));
  }

  setWeight({ weight }: { weight: number }): void {
    this.weight = Math.max(0, Math.min(1, weight));
  }

  /** From the transforms: this Thing's pose and each source's. */
  onPose(pose: Pose & { context?: string }): void {
    if (pose.context === "self") this.#own = pose;
    else if (pose.context) this.#poses.set(pose.context, pose);
    this.#waiting -= 1;
    if (this.#waiting === 0 && this.#own) this.#solve(this.#own);
  }

  #solve(own: Pose): void {
    const sources = this.sources.map((s) => ({ pose: this.#poses.get(s.thing), w: s.weight ?? 1 })).filter((s) => s.pose) as { pose: Pose; w: number }[];
    const total = sources.reduce((a, s) => a + s.w, 0);
    if (total <= 0) return;
    const avg = (f: (p: Pose) => V): V => sources.reduce((acc, s) => acc.map((v, i) => v + (f(s.pose)[i] as number) * (s.w / total)) as V, [0, 0, 0] as V);
    const pos = avg((p) => [p.x, p.y, p.z]);
    const rot = avg((p) => [p.rx, p.ry, p.rz]);
    const ownPos: V = [own.x, own.y, own.z];
    const ownRot: V = [own.rx, own.ry, own.rz];
    const blend = (from: V, to: V): V => from.map((v, i) => (this.axes[i] ? v + ((to[i] as number) - v) * this.weight : v)) as V;
    if (this.kind === "position") {
      const p = blend(ownPos, [pos[0] + this.offset[0], pos[1] + this.offset[1], pos[2] + this.offset[2]]);
      this.send(this.transform, "setPosition", { x: p[0], y: p[1], z: p[2] });
    } else if (this.kind === "rotation") {
      const r = blend(ownRot, [rot[0] + this.rotationOffset[0], rot[1] + this.rotationOffset[1], rot[2] + this.rotationOffset[2]]);
      this.send(this.transform, "setRotation", { rx: r[0], ry: r[1], rz: r[2] });
    } else if (this.kind === "parent") {
      const o = rotate(this.offset, rot);
      const p = blend(ownPos, [pos[0] + o[0], pos[1] + o[1], pos[2] + o[2]]);
      const r = blend(ownRot, [rot[0] + this.rotationOffset[0], rot[1] + this.rotationOffset[1], rot[2] + this.rotationOffset[2]]);
      this.send(this.transform, "setPosition", { x: p[0], y: p[1], z: p[2] });
      this.send(this.transform, "setRotation", { rx: r[0], ry: r[1], rz: r[2] });
    } else {
      const d: V = [pos[0] - own.x, pos[1] - own.y, pos[2] - own.z];
      const face: V =
        this.plane === "2d"
          ? [own.rx, own.ry, Math.atan2(d[1], d[0]) + this.rotationOffset[2]]
          : [-Math.atan2(d[1], Math.hypot(d[0], d[2])) + this.rotationOffset[0], Math.atan2(d[0], d[2]) + this.rotationOffset[1], own.rz + this.rotationOffset[2]];
      const r = blend(ownRot, face);
      this.send(this.transform, "setRotation", { rx: r[0], ry: r[1], rz: r[2] });
    }
  }
}

export default Constraint;
