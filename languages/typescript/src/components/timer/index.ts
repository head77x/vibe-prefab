// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/**
 * Fires OnTimer every interval milliseconds while enabled (Delphi's TTimer). It counts Program time, so it
 * follows the time scale and stops while the Program is paused. If a tick is late, it fires once, not once
 * per missed interval.
 *
 * @tags system, vcl
 */
export class Timer extends Component {
  /** Milliseconds between firings. */
  interval = 1000;
  enabled = true;
  /** Sent every interval: { sender, count }. */
  onTimer: Handler | null = null;

  #elapsed = 0;
  #count = 0;

  update(dt: number): void {
    if (!this.enabled || this.interval <= 0) return;
    this.#elapsed += dt * 1000;
    if (this.#elapsed < this.interval) return;
    this.#elapsed %= this.interval;
    this.#count += 1;
    fire((to, a, p) => this.send(to, a, p), this.onTimer, "onTimer", { sender: this.thingId, count: this.#count });
  }

  /** Start or stop; starting counts the interval from now. */
  setEnabled({ enabled }: { enabled: boolean }): void {
    this.enabled = enabled;
    this.#elapsed = 0;
  }

  setInterval({ interval }: { interval: number }): void {
    this.interval = interval;
    this.#elapsed = 0;
  }
}

export default Timer;
