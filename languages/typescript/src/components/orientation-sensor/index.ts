// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { askSensorPermission } from "../motion-sensor/index.js";

type OrientationEvent = { alpha: number | null; beta: number | null; gamma: number | null; absolute?: boolean; webkitCompassHeading?: number };
type Target = { addEventListener(type: string, fn: (e: never) => void): void; removeEventListener(type: string, fn: (e: never) => void): void };

/** Compass heading in degrees from north, clockwise, from an orientation reading. */
export function heading(e: OrientationEvent): number | null {
  if (typeof e.webkitCompassHeading === "number") return e.webkitCompassHeading;
  if (e.alpha === null || e.alpha === undefined) return null;
  return (360 - e.alpha) % 360;
}

/**
 * Which way the device points (FireMonkey's TOrientationSensor and the compass): alpha (around z), beta
 * (front-back tilt), gamma (left-right tilt) in degrees, and the compass heading, from deviceorientation.
 * While active it reports at most every `interval` ms. On iOS, call requestPermission from a click first.
 *
 * @platform browser
 * @tags fmx, sensor
 */
export class OrientationSensor extends Component {
  active = false;
  /** Smallest time between reports, in ms. */
  interval = 100;
  /** Where deviceorientation events come from; null means the window. */
  target: Target | null = null;
  /** { sender, alpha, beta, gamma, heading, absolute }. */
  onDataChanged: Handler | null = null;
  onError: Handler | null = null;

  #last = -Infinity;
  #on = false;
  readonly #handler = (e: OrientationEvent) => {
    const now = Date.now();
    if (now - this.#last < this.interval) return;
    this.#last = now;
    fire((to, a, p) => this.send(to, a, p), this.onDataChanged, "onDataChanged", { sender: this.thingId, alpha: e.alpha ?? 0, beta: e.beta ?? 0, gamma: e.gamma ?? 0, heading: heading(e), absolute: !!e.absolute });
  };

  start(): void {
    if (this.active) this.setActive({ active: true });
  }

  destroy(): void {
    this.setActive({ active: false });
  }

  setActive({ active }: { active: boolean }): void {
    this.active = active;
    const target = this.target ?? (globalThis as { window?: Target }).window ?? null;
    if (!target) return active ? fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, error: "this platform has no orientation sensor" }) : undefined;
    if (active && !this.#on) target.addEventListener("deviceorientation", this.#handler as (e: never) => void);
    if (!active && this.#on) target.removeEventListener("deviceorientation", this.#handler as (e: never) => void);
    this.#on = active;
  }

  /**
   * Ask to read orientation (needed on iOS, from a click).
   * @replies granted: boolean - Allowed.
   */
  requestPermission({ reply }: { reply?: Reply }): void {
    this.defer(askSensorPermission("DeviceOrientationEvent").then((granted) => this.reply(reply, { granted }), (e: Error) => this.reply(reply, { error: e.message })));
  }
}

export default OrientationSensor;
