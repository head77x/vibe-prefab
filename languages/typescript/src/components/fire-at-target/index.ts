// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

/** Every `interval` seconds, aims the Thing's Weapon at another Thing (by id) and fires. Does nothing while the target does not exist. */
export class FireAtTarget extends Component {
  /** Id of the Thing to aim at; it needs a component keyed "transform". */
  target = "player";
  interval = 1.5;
  /** Seconds before the first shot. */
  firstDelay = 1;
  weapon: Address = { component: "weapon" };
  transform: Address = { component: "transform" };

  #wait = Number.NaN;
  #own: Pose | undefined;

  start(): void {
    this.#wait = this.firstDelay;
  }

  update(dt: number): void {
    this.#wait -= dt;
    if (this.#wait > 0) return;
    this.#wait = this.interval;
    this.send(this.transform, "getPose", { reply: this.replyTo("onOwnPose") });
    this.send({ thing: this.target, component: "transform" }, "getPose", { reply: this.replyTo("onTargetPose") });
  }

  onOwnPose(pose: Pose): void {
    this.#own = pose;
  }

  onTargetPose({ x, y }: Pose): void {
    if (!this.#own) return;
    this.send(this.weapon, "fire", { dx: x - this.#own.x, dy: y - this.#own.y });
  }
}

export default FireAtTarget;
