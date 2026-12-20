// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { sampleTrack, type Track } from "../animator/index.js";

/** A track of a timeline: keyed values, clips that switch something on and off, or signals at moments. */
export type TimelineTrack =
  | ({ kind: "value"; target: Address } & Omit<Track, "target">)
  | { kind: "activation"; target: Address; clips: { start: number; end: number }[]; enter?: { action: string; payload?: Record<string, unknown> }; exit?: { action: string; payload?: Record<string, unknown> } }
  | { kind: "signal"; target: Address; markers: { time: number; action: string; payload?: Record<string, unknown> }[] };

const ENTER = { action: "setVisible", payload: { visible: true } };
const EXIT = { action: "setVisible", payload: { visible: false } };

/**
 * Plays a timeline (Unity's PlayableDirector with a TimelineAsset). Value tracks key any action's property
 * over time (as Animator clips do, with the same sampling); activation tracks switch something on while a clip
 * runs (by default setVisible true / false); signal tracks call actions when playback passes their markers
 * (SignalEmitter). wrapMode at the end: "none" stops and switches every clip off, "hold" stays on the last
 * frame, "loop" starts over. setTime scrubs without firing signals.
 *
 * @tags animation, timeline, unity
 */
export class PlayableDirector extends Component {
  tracks: TimelineTrack[] = [];
  /** Seconds (0: up to the last key, clip end, or marker). */
  duration = 0;
  wrapMode: "none" | "hold" | "loop" = "hold";
  playOnAwake = false;
  /** Playback speed (1 is real time). */
  speed = 1;
  /** Sent when playback ends ("none" and "hold"): { sender }. */
  onStopped: Handler | null = null;

  #time = 0;
  #playing = false;
  /** Which activation clips are on, by track and clip index. */
  #on = new Set<string>();

  start(): void {
    this.#evaluate();
    if (this.playOnAwake) this.play();
  }

  update(dt: number): void {
    if (!this.#playing) return;
    const end = this.#duration();
    const from = this.#time;
    let to = from + dt * this.speed;
    if (to >= end) {
      if (this.wrapMode === "loop" && end > 0) {
        this.#signals(from, end);
        to %= end;
        this.#signals(-1, to);
      } else {
        this.#signals(from, end);
        this.#time = end;
        this.#playing = false;
        if (this.wrapMode === "none") {
          this.#time = 0;
          this.#switchAllOff();
        } else this.#evaluate();
        fire((t, a, p) => this.send(t, a, p), this.onStopped, "onStopped", { sender: this.thingId });
        return;
      }
    } else this.#signals(from, to);
    this.#time = to;
    this.#evaluate();
  }

  /** Play from the current time (from the start when it was at the end). Markers at the starting moment fire. */
  play(): void {
    if (this.#time >= this.#duration()) this.#time = 0;
    if (!this.#playing) this.#signals(-1, this.#time, true);
    this.#playing = true;
    this.#evaluate();
  }

  pause(): void {
    this.#playing = false;
  }

  /** Keep playing after a pause. */
  resume(): void {
    this.#playing = true;
  }

  /** Stop, rewind, and switch every activation clip off. */
  stop(): void {
    this.#playing = false;
    this.#time = 0;
    this.#switchAllOff();
  }

  /** Scrub to a time: values and activations follow, signals do not fire. */
  setTime({ time }: { time: number }): void {
    this.#time = Math.max(0, Math.min(this.#duration(), time));
    this.#evaluate();
  }

  /** Replace the tracks (switching the old activation clips off first). */
  setTracks({ tracks, duration = this.duration }: { tracks: TimelineTrack[]; duration?: number }): void {
    this.#switchAllOff();
    this.tracks = tracks;
    this.duration = duration;
    this.#evaluate();
  }

  /**
   * Answer where playback is.
   * @replies time: number - Seconds.
   * @replies duration: number - The timeline's length.
   * @replies playing: boolean - Playing.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { time: this.#time, duration: this.#duration(), playing: this.#playing });
  }

  #duration(): number {
    if (this.duration > 0) return this.duration;
    let end = 0;
    for (const t of this.tracks) {
      if (t.kind === "value") end = Math.max(end, ...t.keys.map((k) => k[0]));
      else if (t.kind === "activation") end = Math.max(end, ...t.clips.map((c) => c.end));
      else end = Math.max(end, ...t.markers.map((m) => m.time));
    }
    return end;
  }

  /** Fire the markers after `from` up to `to` (and at `to` exactly; with `at`, only those at `to`). */
  #signals(from: number, to: number, at = false): void {
    for (const t of this.tracks) {
      if (t.kind !== "signal") continue;
      for (const m of t.markers) if ((at ? m.time === to : m.time > from && m.time <= to)) this.send(t.target, m.action, { ...m.payload });
    }
  }

  #evaluate(): void {
    const time = this.#time;
    this.tracks.forEach((t, ti) => {
      if (t.kind === "value") {
        const value = sampleTrack(t as Track, time);
        if (value !== undefined) this.send(t.target, t.action, { [t.property]: value });
      } else if (t.kind === "activation") {
        t.clips.forEach((c, ci) => {
          const key = `${ti}/${ci}`;
          const inside = time >= c.start && time < c.end;
          if (inside === this.#on.has(key)) return;
          if (inside) this.#on.add(key);
          else this.#on.delete(key);
          const step = inside ? (t.enter ?? ENTER) : (t.exit ?? EXIT);
          this.send(t.target, step.action, { ...step.payload });
        });
      }
    });
  }

  #switchAllOff(): void {
    for (const key of this.#on) {
      const t = this.tracks[Number(key.split("/")[0])];
      if (t?.kind === "activation") {
        const step = t.exit ?? EXIT;
        this.send(t.target, step.action, { ...step.payload });
      }
    }
    this.#on.clear();
  }
}

export default PlayableDirector;
