// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

type Xyz = { x: number | null; y: number | null; z: number | null } | null;
type MotionEvent = { acceleration: Xyz; accelerationIncludingGravity: Xyz; rotationRate: { alpha: number | null; beta: number | null; gamma: number | null } | null; interval?: number };
type Target = { addEventListener(type: string, fn: (e: never) => void): void; removeEventListener(type: string, fn: (e: never) => void): void };

const xyz = (v: Xyz) => ({ x: v?.x ?? 0, y: v?.y ?? 0, z: v?.z ?? 0 });

/** Ask for permission to read motion or orientation where the platform requires it (iOS); true elsewhere. */
export async function askSensorPermission(kind: "DeviceMotionEvent" | "DeviceOrientationEvent"): Promise<boolean> {
  const Event = (globalThis as Record<string, unknown>)[kind] as { requestPermission?: () => Promise<string> } | undefined;
  if (!Event?.requestPermission) return true;
  return (await Event.requestPermission()) === "granted";
}

/**
 * How the device moves (FireMonkey's TMotionSensor): acceleration with and without gravity (m/s²) and
 * rotation rate (°/s), from devicemotion. While active it reports at most every `interval` ms. On iOS,
 * call requestPermission from a button click first.
 *
 * @platform browser
 * @tags fmx, sensor
 */
export class MotionSensor extends Component {
  active = false;
  /** Smallest time between reports, in ms (UpdateInterval). */
  interval = 100;
  /** Where devicemotion events come from; null means the window. */
  target: Target | null = null;
  /** { sender, acceleration: {x,y,z}, gravity: {x,y,z}, rotation: {alpha,beta,gamma} }. */
  onDataChanged: Handler | null = null;
  onError: Handler | null = null;

  #last = -Infinity;
  readonly #handler = (e: MotionEvent) => {
    const now = Date.now();
    if (now - this.#last < this.interval) return;
    this.#last = now;
    const r = e.rotationRate;
    fire((to, a, p) => this.send(to, a, p), this.onDataChanged, "onDataChanged", { sender: this.thingId, acceleration: xyz(e.acceleration), gravity: xyz(e.accelerationIncludingGravity), rotation: { alpha: r?.alpha ?? 0, beta: r?.beta ?? 0, gamma: r?.gamma ?? 0 } });
  };
  #on = false;

  start(): void {
    if (this.active) this.setActive({ active: true });
  }

  destroy(): void {
    this.setActive({ active: false });
  }

  setActive({ active }: { active: boolean }): void {
    this.active = active;
    const target = this.target ?? (globalThis as { window?: Target }).window ?? null;
    if (!target) return active ? fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, error: "this platform has no motion sensor" }) : undefined;
    if (active && !this.#on) target.addEventListener("devicemotion", this.#handler as (e: never) => void);
    if (!active && this.#on) target.removeEventListener("devicemotion", this.#handler as (e: never) => void);
    this.#on = active;
  }

  /**
   * Ask to read motion (needed on iOS, from a click).
   * @replies granted: boolean - Allowed.
   */
  requestPermission({ reply }: { reply?: Reply }): void {
    this.defer(askSensorPermission("DeviceMotionEvent").then((granted) => this.reply(reply, { granted }), (e: Error) => this.reply(reply, { error: e.message })));
  }
}

export default MotionSensor;
