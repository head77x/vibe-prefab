// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

export type Interpolation = "linear" | "quadratic" | "cubic" | "quartic" | "quintic" | "sinusoidal" | "exponential" | "circular" | "elastic" | "back" | "bounce";
export type AnimationType = "in" | "out" | "inOut";

const bounceOut = (t: number): number => {
  const [n, d] = [7.5625, 2.75];
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};
const EASE_IN: Record<Interpolation, (t: number) => number> = {
  linear: (t) => t,
  quadratic: (t) => t ** 2,
  cubic: (t) => t ** 3,
  quartic: (t) => t ** 4,
  quintic: (t) => t ** 5,
  sinusoidal: (t) => 1 - Math.cos((t * Math.PI) / 2),
  exponential: (t) => (t === 0 ? 0 : 2 ** (10 * (t - 1))),
  circular: (t) => 1 - Math.sqrt(1 - t * t),
  elastic: (t) => (t === 0 || t === 1 ? t : -(2 ** (10 * (t - 1))) * Math.sin(((t - 1.075) * 2 * Math.PI) / 0.3)),
  back: (t) => t * t * (2.70158 * t - 1.70158),
  bounce: (t) => 1 - bounceOut(1 - t),
};

/** FireMonkey's interpolation: how far along (0-1) an animation is at time t (0-1). */
export function ease(t: number, interpolation: Interpolation = "linear", type: AnimationType = "in"): number {
  const f = EASE_IN[interpolation];
  const x = Math.max(0, Math.min(1, t));
  if (type === "in") return f(x);
  if (type === "out") return 1 - f(1 - x);
  return x < 0.5 ? f(2 * x) / 2 : 1 - f(2 - 2 * x) / 2;
}

/** Mix two "#rrggbb" colors (TColorAnimation). */
export function mixColor(from: string, to: string, k: number): string {
  const rgb = (c: string) => {
    const h = c.replace("#", "");
    const full = h.length === 3 ? [...h].map((x) => x + x).join("") : h;
    return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16) || 0);
  };
  const [a, b] = [rgb(from), rgb(to)];
  return `#${a.map((v, i) => Math.round(v + ((b[i] as number) - v) * k).toString(16).padStart(2, "0")).join("")}`;
}

/** The point a fraction k along a polyline (TPathAnimation). */
export function alongPath(points: [number, number][], k: number): [number, number] {
  if (points.length === 0) return [0, 0];
  if (points.length === 1) return points[0] as [number, number];
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - (points[i] as [number, number])[0], p[1] - (points[i] as [number, number])[1]));
  let left = Math.max(0, Math.min(1, k)) * lengths.reduce((s, l) => s + l, 0);
  for (let i = 0; i < lengths.length; i++) {
    const l = lengths[i] as number;
    if (left <= l || i === lengths.length - 1) {
      const [a, b] = [points[i] as [number, number], points[i + 1] as [number, number]];
      const f = l > 0 ? Math.min(1, left / l) : 1;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    left -= l;
  }
  return points.at(-1) as [number, number];
}

/**
 * Changes a property over time (FireMonkey's TFloatAnimation, TColorAnimation, TPathAnimation, and
 * TFloatKeyAnimation-like loops). Every update it calls target's action with { [property]: value } —
 * for example control's setTransform with rotationAngle, control's setBounds with left, or shape's
 * setProps with fill. A path animation sends properties [x, y] (default left and top). It runs on
 * Program time, so it pauses and speeds up with the Program's time scale.
 *
 * @tags ui, fmx, animation
 */
export class Animation extends Component {
  /** Who is animated, and which action and payload field get the value. */
  target: Address = { component: "control" };
  action = "setTransform";
  property = "rotationAngle";
  kind: "float" | "color" | "path" = "float";
  /** Start and stop values: numbers (float) or "#rrggbb" (color). */
  from: number | string = 0;
  to: number | string = 360;
  /** Points to move along (path); the two values go to properties[0] and properties[1]. */
  path: [number, number][] = [];
  properties: [string, string] = ["left", "top"];
  /** Seconds (Duration) and seconds before starting (Delay). */
  duration = 0.2;
  delay = 0;
  interpolation: Interpolation = "linear";
  animationType: AnimationType = "in";
  /** Start over when done (Loop); go back and forth (AutoReverse); run from `to` to `from` (Inverse). */
  loop = false;
  autoReverse = false;
  inverse = false;
  /** Run from the start (Enabled = True at design time). */
  enabled = false;
  /** Sent when a non-looping animation ends: { sender }. */
  onFinish: Handler | null = null;

  #running = false;
  #paused = false;
  #elapsed = 0;
  #backward = false;

  start(): void {
    if (this.enabled) this.play();
  }

  update(dt: number): void {
    if (!this.#running || this.#paused) return;
    this.#elapsed += dt;
    const local = this.#elapsed - this.delay;
    if (local < 0) return;
    const t = this.duration > 0 ? Math.min(1, local / this.duration) : 1;
    this.#apply(t);
    if (t < 1) return;
    if (this.autoReverse && !this.#backward) {
      this.#backward = true;
      this.#elapsed = this.delay;
    } else if (this.loop) {
      this.#backward = false;
      this.#elapsed = this.delay;
    } else {
      this.#running = false;
      fire((to, a, p) => this.send(to, a, p), this.onFinish, "onFinish", { sender: this.thingId });
    }
  }

  /** Start from the beginning (Start). */
  play(): void {
    this.#running = true;
    this.#paused = false;
    this.#backward = false;
    this.#elapsed = 0;
    if (this.delay <= 0) this.#apply(0);
  }

  /** Stop and jump to the end value (Stop). */
  stop(): void {
    if (!this.#running) return;
    this.#running = false;
    this.#backward = false;
    this.#apply(1);
  }

  /** Stop where it is (StopAtCurrent). */
  stopAtCurrent(): void {
    this.#running = false;
  }

  pause(): void {
    this.#paused = true;
  }

  resume(): void {
    this.#paused = false;
  }

  /** Change what the animation goes between (and how long it takes). */
  setRange({ from = this.from, to = this.to, duration = this.duration }: { from?: number | string; to?: number | string; duration?: number }): void {
    Object.assign(this, { from, to, duration });
  }

  #apply(t: number): void {
    const forward = this.#backward ? 1 - t : t;
    const k = ease(this.inverse ? 1 - forward : forward, this.interpolation, this.animationType);
    if (this.kind === "path") {
      const [x, y] = alongPath(this.path, k);
      return this.send(this.target, this.action, { [this.properties[0]]: Number(x.toFixed(3)), [this.properties[1]]: Number(y.toFixed(3)) });
    }
    const value = this.kind === "color" ? mixColor(String(this.from), String(this.to), Math.max(0, Math.min(1, k))) : Number((Number(this.from) + (Number(this.to) - Number(this.from)) * k).toFixed(4));
    this.send(this.target, this.action, { [this.property]: value });
  }
}

export default Animation;
