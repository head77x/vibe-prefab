// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";

export type SpawnChoice = { prefab: string; weight: number; /** Added to weight at full difficulty. */ grow?: number };

/**
 * Spawns prefabs at random x positions along a line, faster as time goes on. Difficulty rises from 0 to 1
 * over `rampTime` seconds; the interval shrinks from `startInterval` to `minInterval` and each prefab's
 * weight grows by its `grow`. Random numbers come from a Random component, so runs are repeatable.
 */
export class Spawner extends Component {
  enabled = true;
  choices: SpawnChoice[] = [];
  /** Spawn positions: x between xMin and xMax, at height y. */
  xMin = -5;
  xMax = 5;
  y = 10;
  startInterval = 1.1;
  minInterval = 0.3;
  rampTime = 90;
  /** Each interval is multiplied by a random factor between 1 - jitter and 1 + jitter. */
  jitter = 0.3;
  firstDelay = 1;
  random: Address = { component: "random" };

  #time = 0;
  #wait = Number.NaN;
  #asking = false;

  start(): void {
    this.#wait = this.firstDelay;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    this.#time += dt;
    this.#wait -= dt;
    if (this.#wait > 0 || this.#asking) return;
    this.#asking = true;
    this.send(this.random, "next", { count: 3, reply: this.replyTo("onRandom") });
  }

  setEnabled({ enabled }: { enabled: boolean }): void {
    this.enabled = enabled;
  }

  /** Back to difficulty 0 and the first delay. */
  restart(): void {
    this.#time = 0;
    this.#wait = this.firstDelay;
    this.#asking = false;
  }

  onRandom({ values }: { values: number[] }): void {
    this.#asking = false;
    if (!this.enabled) return;
    const [pick = 0, place = 0, gap = 0] = values;
    const difficulty = this.rampTime > 0 ? Math.min(1, this.#time / this.rampTime) : 1;
    const weights = this.choices.map((c) => Math.max(0, c.weight + (c.grow ?? 0) * difficulty));
    const total = weights.reduce((sum, w) => sum + w, 0);
    let roll = pick * total;
    const choice = this.choices.find((_, i) => (roll -= weights[i] as number) < 0) ?? this.choices.at(-1);
    if (choice) {
      this.spawn(choice.prefab, { overrides: { transform: { x: this.xMin + place * (this.xMax - this.xMin), y: this.y } } });
    }
    const interval = this.startInterval + (this.minInterval - this.startInterval) * difficulty;
    this.#wait = interval * (1 - this.jitter + 2 * this.jitter * gap);
  }
}

export default Spawner;
