// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

/** What a Transform answers with: its Thing and its position and rotation (in the world). */
export type Pose = { thing: string; x: number; y: number; z: number; rx: number; ry: number; rz: number };

type V3 = [number, number, number];
type M3 = [number, number, number, number, number, number, number, number, number];

/** The rotation matrix of Euler XYZ angles as three.js builds it (Rx·Ry·Rz), row by row. */
export function eulerMatrix(rx: number, ry: number, rz: number): M3 {
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  return [cb * cc, -cb * sc, sb, ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb, sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb];
}

const mul = (a: M3, b: M3): M3 => {
  const out = new Array(9).fill(0) as M3;
  const g = (m: M3, i: number) => m[i] as number;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = g(a, r * 3) * g(b, c) + g(a, r * 3 + 1) * g(b, 3 + c) + g(a, r * 3 + 2) * g(b, 6 + c);
  return out;
};
const apply = (m: M3, v: V3, transpose = false): V3 =>
  transpose
    ? [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]
    : [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

/** Euler XYZ angles of a rotation matrix (three.js setFromRotationMatrix, order XYZ). */
function matrixEuler(m: M3): V3 {
  const ry = Math.asin(Math.max(-1, Math.min(1, m[2])));
  return Math.abs(m[2]) < 0.9999999 ? [Math.atan2(-m[5], m[8]), ry, Math.atan2(-m[1], m[0])] : [Math.atan2(m[7], m[4]), ry, 0];
}

/** A local pose placed in its parent's (world) pose. */
export function composePose(parent: Omit<Pose, "thing">, local: Omit<Pose, "thing">): Omit<Pose, "thing"> {
  const pm = eulerMatrix(parent.rx, parent.ry, parent.rz);
  const [x, y, z] = apply(pm, [local.x, local.y, local.z]);
  const [rx, ry, rz] = matrixEuler(mul(pm, eulerMatrix(local.rx, local.ry, local.rz)));
  return { x: parent.x + x, y: parent.y + y, z: parent.z + z, rx, ry, rz };
}

/** A world pose in a parent's local space (what local values put it there): the inverse of composePose. */
export function relativePose(parent: Omit<Pose, "thing">, world: Omit<Pose, "thing">): Omit<Pose, "thing"> {
  const pm = eulerMatrix(parent.rx, parent.ry, parent.rz);
  const pt: M3 = [pm[0], pm[3], pm[6], pm[1], pm[4], pm[7], pm[2], pm[5], pm[8]];
  const [x, y, z] = apply(pm, [world.x - parent.x, world.y - parent.y, world.z - parent.z], true);
  const [rx, ry, rz] = matrixEuler(mul(pt, eulerMatrix(world.rx, world.ry, world.rz)));
  return { x, y, z, rx, ry, rz };
}

/** A world point in a parent's local space (the inverse of placing it). */
export function toLocalPoint(parent: Omit<Pose, "thing">, world: V3): V3 {
  return apply(eulerMatrix(parent.rx, parent.ry, parent.rz), [world[0] - parent.x, world[1] - parent.y, world[2] - parent.z], true);
}

/**
 * Position and rotation of a Thing (like Unity's Transform). Other components move it and ask for it by message.
 * With a parent (another Thing with a Transform), its values are local to the parent's, and it moves and turns
 * with the parent: getPose answers where it is in the world, worked out through the chain of parents.
 * @tags core, motion
 */
export class Transform extends Component {
  x = 0;
  y = 0;
  z = 0;
  /** Rotation in radians around x, y, z (Euler XYZ). */
  rx = 0;
  ry = 0;
  rz = 0;
  /** Thing id of the parent ("" for none); its Transform's key is "transform". */
  parent = "";

  moveBy({ dx = 0, dy = 0, dz = 0 }: { dx?: number; dy?: number; dz?: number }): void {
    this.x += dx;
    this.y += dy;
    this.z += dz;
  }

  /** Place it (local to the parent when it has one). */
  setPosition({ x = this.x, y = this.y, z = this.z }: { x?: number; y?: number; z?: number }): void {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  rotateBy({ rx = 0, ry = 0, rz = 0 }: { rx?: number; ry?: number; rz?: number }): void {
    this.rx += rx;
    this.ry += ry;
    this.rz += rz;
  }

  setRotation({ rx = this.rx, ry = this.ry, rz = this.rz }: { rx?: number; ry?: number; rz?: number }): void {
    this.rx = rx;
    this.ry = ry;
    this.rz = rz;
  }

  /** Change (or clear, with "") the parent. Its local values stay as they are. */
  setParent({ parent }: { parent: string }): void {
    this.parent = parent === this.thingId ? "" : parent;
  }

  /** Place it at a point in the world, whatever its parent (worked out from the parent's pose). */
  setWorldPosition({ x, y, z }: { x: number; y: number; z: number }): void {
    if (!this.parent) return this.setPosition({ x, y, z });
    this.send({ thing: this.parent, component: "transform" }, "getPose", { reply: this.replyTo("onParentPose", { place: [x, y, z] }) });
  }

  /**
   * Answer where it is in the world.
   * @replies thing: string - Its Thing.
   * @replies x: number - World position x (y, z likewise).
   * @replies rx: number - World rotation around x, radians (ry, rz likewise).
   */
  getPose({ reply }: { reply?: Reply }): void {
    if (!this.parent) return this.reply(reply, this.#local());
    this.send({ thing: this.parent, component: "transform" }, "getPose", { reply: this.replyTo("onParentPose", { reply }) });
  }

  /**
   * Answer its own values, local to its parent.
   * @replies parent: string - The parent's Thing id ("" for none).
   */
  getLocalPose({ reply }: { reply?: Reply }): void {
    this.reply(reply, { ...this.#local(), parent: this.parent });
  }

  /** From the parent: its world pose, to answer a getPose or to place this at a world point. */
  onParentPose(pose: Pose & { context: { reply?: Reply; place?: V3 } }): void {
    const { context } = pose;
    if (context.place) {
      const [x, y, z] = toLocalPoint(pose, context.place);
      return this.setPosition({ x, y, z });
    }
    this.reply(context.reply, { thing: this.thingId, ...composePose(pose, this.#local()) });
  }

  #local(): Pose {
    return { thing: this.thingId, x: this.x, y: this.y, z: this.z, rx: this.rx, ry: this.ry, rz: this.rz };
  }
}

export default Transform;
