// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/**
 * Hit points. Hits from listed layers (or damage messages) lower them; after a hit the Thing can be
 * invincible for a while. Broadcasts onDamaged({ hp, invincible }) and, at 0, onDeath() to its own Thing,
 * and tells its listeners onHealth({ thing, hp }).
 */
export class Health extends Component {
  hp = 1;
  /** Collision layers that cause 1 damage per hit. */
  hurtBy: string[] = [];
  /** Seconds of invincibility after taking damage. */
  invincibleTime = 0;
  /** Destroy the Thing when hp reaches 0. */
  destroyOnDeath = true;
  /** Told onHealth({ thing, hp }) at start and after every change. */
  listeners: Address[] = [];

  #invincible = 0;
  #dead = false;

  start(): void {
    this.#notify();
  }

  update(dt: number): void {
    this.#invincible = Math.max(0, this.#invincible - dt);
  }

  onHit({ otherLayer }: { otherLayer: string }): void {
    if (this.hurtBy.includes(otherLayer)) this.damage({ amount: 1 });
  }

  damage({ amount = 1 }: { amount?: number }): void {
    if (this.#dead || this.#invincible > 0 || amount <= 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.#invincible = this.invincibleTime;
    this.broadcast("onDamaged", { hp: this.hp, invincible: this.invincibleTime });
    this.#notify();
    if (this.hp === 0) {
      this.#dead = true;
      this.broadcast("onDeath", {});
      if (this.destroyOnDeath) this.destroyThing();
    }
  }

  #notify(): void {
    for (const listener of this.listeners) this.send(listener, "onHealth", { thing: this.thingId, hp: this.hp });
  }
}

export default Health;
