// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import type { Contact, Vec3 } from "../../interfaces/physics.js";
import type { Pose } from "../transform/index.js";

const EVENT: Record<string, string> = { "enter|false": "onCollisionEnter", "stay|false": "onCollisionStay", "exit|false": "onCollisionExit", "enter|true": "onTriggerEnter", "stay|true": "onTriggerStay", "exit|true": "onTriggerExit" };

/** The Unity messages a contact becomes (onCollisionEnter…, plus onHit on enter and stay), for anything that registers colliders. */
export function contactMessages(c: Contact): { action: string; payload: Record<string, unknown> }[] {
  const payload = { other: c.other, otherLayer: c.otherLayer, point: c.point, normal: c.normal, relativeSpeed: c.relativeSpeed };
  const out = [{ action: EVENT[`${c.kind}|${c.trigger}`] as string, payload }];
  if (c.kind !== "exit") out.push({ action: "onHit", payload: { other: c.other, otherLayer: c.otherLayer } as never });
  return out;
}

/**
 * A collision shape (Unity's BoxCollider, SphereCollider, CapsuleCollider, and their 2D versions
 * CircleCollider2D, BoxCollider2D, CapsuleCollider2D, PolygonCollider2D, and TerrainCollider as a heightfield). With a rigidbody on the same
 * Thing it moves with the body; without one it follows the transform. A trigger only reports, it does
 * not push. Contacts are broadcast to every component of the Thing as Unity's messages —
 * onCollisionEnter / Stay / Exit and onTriggerEnter / Stay / Exit with { other, otherLayer, point, normal,
 * relativeSpeed } — and as onHit({ other, otherLayer }) on enter and stay, for simple games.
 *
 * @tags physics, unity
 */
export class Collider extends Component {
  /** circle / box / capsule / polygon in 2D worlds; sphere / box / capsule / heightfield in 3D worlds. */
  shape: "circle" | "box" | "capsule" | "polygon" | "sphere" | "heightfield" = "circle";
  radius = 0.5;
  /** Box size (x, y, z). */
  size: Vec3 = [1, 1, 1];
  /** Capsule length from end to end, along y. */
  height = 2;
  /** Convex polygon corners (2D), around the Thing's position. */
  points: [number, number][] = [];
  /** Heightfield samples heights[row][col] from 0 to 1 (times size[1]); rows run along z, columns along x, centered on the Thing. A terrain sets them. */
  heights: number[][] = [];
  /** Center of the shape relative to the Thing. */
  offset: Vec3 = [0, 0, 0];
  isTrigger = false;
  layer = "default";
  /** Physic material: friction (0 slides forever) and bounciness (0 to 1). */
  friction = 0.4;
  bounciness = 0;
  /** A collider that never moves (static scenery): its pose is sent once. */
  isStatic = false;
  world: Address = { thing: "physics", component: "world" };
  transform: Address = { component: "transform" };

  #sentOnce = false;
  #dirty = false;

  start(): void {
    this.#askPose();
  }

  update(): void {
    if (!this.isStatic) this.#askPose();
  }

  destroy(): void {
    this.send(this.world, "removeCollider", { id: this.#id() });
  }

  /** Change the shape or material (any of shape, radius, size, height, points, heights, offset, isTrigger, layer, friction, bounciness). */
  setProps(props: Partial<Pick<Collider, "shape" | "radius" | "size" | "height" | "points" | "heights" | "offset" | "isTrigger" | "layer" | "friction" | "bounciness">>): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.#dirty = true;
    this.#askPose();
  }

  /** From the transform: where the Thing is. */
  onPose({ x, y, z, rz }: Pose): void {
    if (this.isStatic && this.#sentOnce && !this.#dirty) return;
    this.#dirty = false;
    this.#sentOnce = true;
    const collider = {
      id: this.#id(),
      body: this.thingId,
      thing: this.thingId,
      shape: this.shape,
      radius: this.radius,
      size: this.size,
      height: this.height,
      points: this.points,
      heights: this.heights,
      offset: this.offset,
      isTrigger: this.isTrigger,
      layer: this.layer,
      friction: this.friction,
      bounciness: this.bounciness,
      position: [x, y, z],
      rotation: rz,
    };
    this.send(this.world, "setCollider", { collider, to: this.#me() });
  }

  /** From the world: something touched this collider. */
  onContact(c: Contact): void {
    for (const m of contactMessages(c)) this.broadcast(m.action, m.payload);
  }

  #askPose(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Collider;
