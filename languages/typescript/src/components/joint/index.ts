// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/**
 * Connects this Thing's rigidbody to another (or to a point in the world) — Unity's joints:
 * "fixed" (FixedJoint), "hinge" (HingeJoint / HingeJoint2D: turns around the anchor), "distance"
 * (DistanceJoint2D: keeps a length; with maxDistanceOnly, a rope), and "spring" (SpringJoint: pulls toward
 * a rest length with frequency and damping). A joint with breakForce breaks when pulled harder.
 *
 * @tags physics, unity
 */
export class Joint extends Component {
  kind: "fixed" | "hinge" | "distance" | "spring" = "hinge";
  /** Thing id of the other body (connectedBody); "" connects to the world at connectedAnchor. */
  connectedBody = "";
  /** Attachment point on this body (local) and on the other one (local; world position without one). */
  anchor: Vec3 = [0, 0, 0];
  connectedAnchor: Vec3 = [0, 0, 0];
  /** Rest length; -1 means the distance when the joint starts. */
  distance = -1;
  maxDistanceOnly = false;
  /** Spring stiffness as oscillations per second, and damping (0 bounces, 1 settles without bouncing). */
  frequency = 2;
  dampingRatio = 0.5;
  /** Force that breaks the joint; 0 never breaks. */
  breakForce = 0;
  /** Sent when the joint breaks: { sender }. */
  onJointBreak: Handler | null = null;
  world: Address = { thing: "physics", component: "world" };

  start(): void {
    const joint = { id: this.#id(), kind: this.kind, a: this.thingId, b: this.connectedBody, anchor: this.anchor, connectedAnchor: this.connectedAnchor, distance: this.distance, maxDistanceOnly: this.maxDistanceOnly, frequency: this.frequency, dampingRatio: this.dampingRatio, breakForce: this.breakForce };
    this.send(this.world, "setJoint", { joint, to: this.#me() });
  }

  destroy(): void {
    this.send(this.world, "removeJoint", { id: this.#id() });
  }

  /** Remove the joint now. */
  disconnect(): void {
    this.send(this.world, "removeJoint", { id: this.#id() });
  }

  /** From the world: the joint broke. Broadcast to the Thing as onJointBreak too (OnJointBreak). */
  onBreak(): void {
    this.broadcast("onJointBreak", { joint: this.componentKey });
    fire((to, a, p) => this.send(to, a, p), this.onJointBreak, "onJointBreak", { sender: this.thingId });
  }

  #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Joint;
