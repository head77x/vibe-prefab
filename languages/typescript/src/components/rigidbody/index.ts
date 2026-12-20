// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";
import type { Pose } from "../transform/index.js";

/**
 * Lets the physics world move the Thing (Unity's Rigidbody and Rigidbody2D): gravity, forces, collisions,
 * and joints act on it, and it writes the result to the transform. Colliders on the same Thing give it its
 * shape. A kinematic body moves only as told (setVelocity, movePosition) but still pushes dynamic ones; a
 * static body never moves.
 *
 * @tags physics, unity
 */
export class Rigidbody extends Component {
  bodyType: "dynamic" | "kinematic" | "static" = "dynamic";
  mass = 1;
  /** Air resistance (drag) and spin resistance (angularDrag). */
  drag = 0;
  angularDrag = 0.05;
  gravityScale = 1;
  freezeRotation = false;
  /** Position axes that never move (Constraints: FreezePosition X / Y / Z). */
  freezePosition: [boolean, boolean, boolean] = [false, false, false];
  /** Starting velocity and spin. */
  velocity: Vec3 = [0, 0, 0];
  angularVelocity = 0;
  /** A force (and torque) applied every step (ConstantForce / ConstantForce2D). */
  constantForce: Vec3 = [0, 0, 0];
  constantTorque = 0;
  world: Address = { thing: "physics", component: "world" };
  transform: Address = { component: "transform" };

  #registered = false;

  start(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  destroy(): void {
    this.send(this.world, "removeBody", { id: this.thingId });
  }

  /** From the transform: the starting pose. */
  onPose({ x, y, z, rz }: Pose): void {
    if (this.#registered) return;
    this.#registered = true;
    this.#register([x, y, z], rz);
  }

  /** From the world: the body's new state. */
  onBodyState({ position, rotation }: { position: Vec3; rotation: number }): void {
    this.send(this.transform, "setPosition", { x: position[0], y: position[1], z: position[2] });
    this.send(this.transform, "setRotation", { rz: rotation });
  }

  /** Push the body (AddForce with ForceMode: force, impulse, acceleration, velocityChange), optionally at a point. */
  addForce({ force, mode = "force", point }: { force: Vec3; mode?: "force" | "impulse" | "acceleration" | "velocityChange"; point?: Vec3 }): void {
    this.send(this.world, "addForce", { id: this.thingId, force, mode, ...(point ? { point } : {}) });
  }

  addTorque({ torque, mode = "force" }: { torque: number; mode?: "force" | "impulse" }): void {
    this.send(this.world, "addTorque", { id: this.thingId, torque, mode });
  }

  setVelocity({ velocity }: { velocity: Vec3 }): void {
    this.send(this.world, "teleport", { id: this.thingId, velocity });
  }

  /** Move to a position (MovePosition / position :=), and optionally a rotation. */
  movePosition({ position, rotation }: { position: Vec3; rotation?: number }): void {
    this.send(this.world, "teleport", { id: this.thingId, position, ...(rotation !== undefined ? { rotation } : {}) });
  }

  /** Change how the body behaves (any of bodyType, mass, drag, angularDrag, gravityScale, freezeRotation, freezePosition, constantForce, constantTorque). */
  setProps(props: Partial<Pick<Rigidbody, "bodyType" | "mass" | "drag" | "angularDrag" | "gravityScale" | "freezeRotation" | "freezePosition" | "constantForce" | "constantTorque">>): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.send(this.world, "getBody", { id: this.thingId, reply: this.replyTo("onCurrent") });
  }

  /** From the world: the current state, to re-register with new settings. */
  onCurrent({ position, rotation, velocity, angularVelocity }: { position?: Vec3; rotation?: number; velocity?: Vec3; angularVelocity?: number }): void {
    if (!position) return;
    this.velocity = velocity ?? this.velocity;
    this.angularVelocity = angularVelocity ?? this.angularVelocity;
    this.#register(position, rotation ?? 0);
  }

  /**
   * Answer the velocity (velocity, angularVelocity).
   * @replies velocity: Vec3 - Velocity.
   * @replies angularVelocity: number - Spin (2D).
   * @replies position: Vec3 - Position.
   */
  getVelocity({ reply }: { reply?: Reply }): void {
    if (reply) this.send(this.world, "getBody", { id: this.thingId, reply });
  }

  #register(position: Vec3, rotation: number): void {
    const body = {
      id: this.thingId,
      type: this.bodyType,
      mass: this.mass,
      drag: this.drag,
      angularDrag: this.angularDrag,
      gravityScale: this.gravityScale,
      freezeRotation: this.freezeRotation,
      freeze: this.freezePosition,
      position,
      rotation,
      velocity: this.velocity,
      angularVelocity: this.angularVelocity,
      constantForce: this.constantForce,
      constantTorque: this.constantTorque,
    };
    this.send(this.world, "setBody", { body, to: this.#me() });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Rigidbody;
