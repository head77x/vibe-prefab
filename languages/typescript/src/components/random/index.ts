// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

/**
 * Deterministic random numbers in [0, 1) (mulberry32). The same seed and the same requests always
 * give the same numbers, so games can be replayed and tested exactly. Not for cryptography.
 */
export class Random extends Component {
  seed = 1;

  #state = Number.NaN;

  start(): void {
    this.#state = this.seed >>> 0;
  }

  next({ count = 1, reply }: { count?: number; reply?: Reply }): void {
    const n = Math.max(0, Math.min(10000, Math.floor(count)));
    const values: number[] = [];
    for (let i = 0; i < n; i++) values.push(this.#next());
    this.reply(reply, { values });
  }

  #next(): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

export default Random;
