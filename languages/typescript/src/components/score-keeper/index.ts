// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

/**
 * Keeps a score and the best score. Tells listeners onScore({ score, best }) whenever they change.
 * With a storage address, the best score is loaded at start and saved on commit.
 */
export class ScoreKeeper extends Component {
  score = 0;
  best = 0;
  listeners: Address[] = [];
  /** A component implementing the storage interface, or null for no saving. */
  storage: Address | null = null;
  storageKey = "best";

  start(): void {
    if (this.storage) this.send(this.storage, "read", { keys: [this.storageKey], reply: this.replyTo("onLoaded") });
    this.#notify();
  }

  add({ points = 0 }: { points?: number }): void {
    this.score += points;
    this.#notify();
  }

  reset(): void {
    this.score = 0;
    this.#notify();
  }

  /** Make the current score the best one if it is higher, and save it. */
  commit(): void {
    if (this.score <= this.best) return;
    this.best = this.score;
    if (this.storage) this.send(this.storage, "write", { key: this.storageKey, text: String(this.best) });
    this.#notify();
  }

  onLoaded({ entries }: { entries?: { text: string }[] }): void {
    const saved = Number(entries?.[0]?.text);
    if (Number.isFinite(saved) && saved > this.best) {
      this.best = saved;
      this.#notify();
    }
  }

  #notify(): void {
    for (const listener of this.listeners) this.send(listener, "onScore", { score: this.score, best: Math.max(this.best, this.score) });
  }
}

export default ScoreKeeper;
