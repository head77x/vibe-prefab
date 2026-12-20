// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

type V3 = [number, number, number];

/**
 * Moves its Thing along a spline (Unity's SplineAnimate): by duration or at a speed, once, looping, or back
 * and forth, optionally turning to face along the curve. Sends onCompleted at the end of a "once" run.
 *
 * @tags animation, unity
 */
export class SplineAnimate extends Component {
  spline: Address = { thing: "path", component: "spline" };
  transform: Address = { component: "transform" };
  /** Seconds for one run along the whole curve (used when speed is 0). */
  duration = 5;
  /** World units per second (0: use duration). */
  speed = 0;
  loop: "once" | "loop" | "pingPong" = "loop";
  /** "tangent" turns the Thing to face along the curve (yaw and pitch); "none" leaves its rotation. */
  alignment: "none" | "tangent" = "tangent";
  /** Where on the curve it starts (0–1). */
  startOffset = 0;
  playOnStart = true;
  /** Sent when a "once" run reaches the end: { sender }. */
  onCompleted: Handler | null = null;

  #time = 0;
  #playing = false;
  #length = 0;
  #t = 0;

  start(): void {
    this.#playing = this.playOnStart;
    this.#ask();
  }

  update(dt: number): void {
    if (!this.#playing) return;
    this.#time += dt;
    const run = this.#run();
    if (this.loop === "once" && this.#time >= run) {
      this.#time = run;
      this.#playing = false;
      this.#ask();
      fire((to, a, p) => this.send(to, a, p), this.onCompleted, "onCompleted", { sender: this.thingId });
      return;
    }
    this.#ask();
  }

  play(): void {
    if (this.loop === "once" && this.#time >= this.#run()) this.#time = 0;
    this.#playing = true;
  }

  pause(): void {
    this.#playing = false;
  }

  /** Back to the start offset, playing. */
  restart(): void {
    this.#time = 0;
    this.#playing = true;
    this.#ask();
  }

  /** Jump to a point of the run (0–1), keeping whether it plays. */
  setNormalizedTime({ t }: { t: number }): void {
    this.#time = Math.max(0, Math.min(1, t)) * this.#run();
    this.#ask();
  }

  /** Change how it moves. */
  setProps(props: { duration?: number; speed?: number; loop?: "once" | "loop" | "pingPong"; alignment?: "none" | "tangent"; spline?: Address }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
  }

  /**
   * Answer where it is.
   * @replies t: number - Where on the curve (0–1).
   * @replies playing: boolean - Moving.
   * @replies time: number - Seconds into the run.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { t: this.#t, playing: this.#playing, time: this.#time });
  }

  /** From the spline: the point to stand on. */
  onPoint({ position, tangent, length }: { position: V3; tangent: V3; length: number }): void {
    this.#length = length;
    this.send(this.transform, "setPosition", { x: position[0], y: position[1], z: position[2] });
    if (this.alignment === "tangent") {
      const back = this.#back();
      const [x, y, z] = back ? [-tangent[0], -tangent[1], -tangent[2]] : tangent;
      this.send(this.transform, "setRotation", { rx: -Math.asin(Math.max(-1, Math.min(1, y))), ry: Math.atan2(x, z) });
    }
  }

  #run(): number {
    return this.speed > 0 && this.#length > 0 ? this.#length / this.speed : Math.max(1e-6, this.duration);
  }

  /** Moving back toward the start (the second half of a ping-pong). */
  #back(): boolean {
    return this.loop === "pingPong" && Math.floor(this.#time / this.#run()) % 2 === 1;
  }

  #ask(): void {
    const run = this.#run();
    let k = this.#time / run;
    if (this.loop === "loop") k %= 1;
    else if (this.loop === "pingPong") {
      const m = k % 2;
      k = m > 1 ? 2 - m : m;
    } else k = Math.min(1, k);
    const t = this.startOffset + k;
    this.#t = t > 1 ? t - 1 : t;
    this.send(this.spline, "evaluate", { t: this.#t, reply: this.replyTo("onPoint") });
  }
}

export default SplineAnimate;
