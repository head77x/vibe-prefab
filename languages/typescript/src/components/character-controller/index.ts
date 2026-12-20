// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";
import type { Pose } from "../transform/index.js";

/**
 * Moves a character that walks into walls instead of through them and is not pushed around by physics
 * (Unity's CharacterController). It is a kinematic capsule in the physics world. move goes a distance
 * now (Move); simpleMove walks at a speed with gravity, in m/s (SimpleMove); jump leaves the ground.
 * It knows whether it stands on something (isGrounded), and broadcasts onControllerColliderHit({ other })
 * to its Thing when it bumps into a collider.
 *
 * @tags physics, unity
 */
export class CharacterController extends Component {
  radius = 0.4;
  height = 1.8;
  /** Highest step it walks up (stepOffset). */
  stepOffset = 0.3;
  layer = "player";
  /** Fall acceleration for simpleMove and jump. */
  gravity = 9.81;
  world: Address = { thing: "physics", component: "world" };
  transform: Address = { component: "transform" };

  #walk: Vec3 = [0, 0, 0];
  #fall = 0;
  #grounded = false;
  #walking = false;

  start(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  update(dt: number): void {
    if (!this.#walking || dt === 0) return;
    this.#fall = this.#grounded && this.#fall <= 0 ? -1 : this.#fall - this.gravity * dt;
    this.#move([this.#walk[0] * dt, this.#fall * dt, this.#walk[2] * dt]);
  }

  destroy(): void {
    this.send(this.world, "removeCollider", { id: this.#id() });
    this.send(this.world, "removeBody", { id: this.thingId });
  }

  /** From the transform: the starting pose; the character joins the world. */
  onPose({ x, y, z }: Pose): void {
    const position: Vec3 = [x, y, z];
    const body = { id: this.thingId, type: "kinematic", mass: 1, drag: 0, angularDrag: 0, gravityScale: 0, freezeRotation: true, freeze: [false, false, false], position, rotation: 0, velocity: [0, 0, 0], angularVelocity: 0 };
    this.send(this.world, "setBody", { body, to: this.#me() });
    const collider = { id: this.#id(), body: this.thingId, thing: this.thingId, shape: "capsule", radius: this.radius, height: this.height, size: [1, 1, 1], points: [], offset: [0, 0, 0], isTrigger: false, layer: this.layer, friction: 0, bounciness: 0, position, rotation: 0 };
    this.send(this.world, "setCollider", { collider, to: this.#me() });
  }

  /** Move by a distance now (Move). */
  move({ motion }: { motion: Vec3 }): void {
    this.#move(motion);
  }

  /** Walk at a speed (x and z, m/s) with gravity, every update until changed (SimpleMove). */
  simpleMove({ speed }: { speed: Vec3 }): void {
    this.#walk = [speed[0], 0, speed[2]];
    this.#walking = true;
  }

  /** Leave the ground with an upward speed (only while grounded). */
  jump({ speed = 5 }: { speed?: number }): void {
    if (!this.#grounded) return;
    this.#fall = speed;
    this.#grounded = false;
    this.#walking = true;
  }

  /**
   * Answer whether the character stands on something.
   * @replies grounded: boolean - isGrounded.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { grounded: this.#grounded });
  }

  /** From the world: where the move ended. */
  onMoved({ position, grounded, ceiling = false, hits = [] }: { position: Vec3; grounded: boolean; ceiling?: boolean; hits?: string[] }): void {
    this.#grounded = grounded;
    if (grounded && this.#fall < 0) this.#fall = 0;
    if (ceiling && this.#fall > 0) this.#fall = 0; // bumped its head
    this.send(this.transform, "setPosition", { x: position[0], y: position[1], z: position[2] });
    for (const other of hits) this.broadcast("onControllerColliderHit", { other });
  }

  /** From the world: contacts with triggers and bodies (passed on like a collider's). */
  onContact(c: { kind: string; trigger: boolean; other: string; otherLayer: string }): void {
    const name = `on${c.trigger ? "Trigger" : "Collision"}${c.kind[0]?.toUpperCase()}${c.kind.slice(1)}`;
    this.broadcast(name, { other: c.other, otherLayer: c.otherLayer });
  }

  /** From the world: a body state (kinematic: unchanged). */
  onBodyState(): void {}

  #move(delta: Vec3): void {
    this.send(this.world, "moveCharacter", { id: this.thingId, delta, stepOffset: this.stepOffset, reply: this.replyTo("onMoved") });
  }

  #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default CharacterController;
