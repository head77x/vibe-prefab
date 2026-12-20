// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { ease, type Interpolation, mixColor } from "../animation/index.js";

/** One animated property: which component and action get it, keyframes [time in seconds, value]. */
export type Track = { target?: Address; action: string; property: string; keys: [number, number | string][]; interpolation?: "step" | Interpolation };
/** An animation event: at a time in the clip, call an action (AnimationEvent). */
export type ClipEvent = { time: number; target?: Address; action: string; payload?: Record<string, unknown> };
/** A keyframed animation (AnimationClip). */
export type Clip = { duration: number; loop?: boolean; tracks: Track[]; events?: ClipEvent[] };
/** A state plays a clip, or a 1D blend tree mixing clips by a float parameter (BlendTree). */
export type Motion = string | { blend: string; clips: { threshold: number; clip: string }[] };
export type AnimatorState = { name: string; motion: Motion; speed?: number };
/** A transition's condition on a parameter (AnimatorCondition). */
export type Condition = { parameter: string; mode: "if" | "ifNot" | "greater" | "less" | "equals" | "notEqual"; threshold?: number };
/** From a state ("Any" for any state) to another, when every condition holds, optionally after exitTime, cross-fading for duration seconds. */
export type Transition = { from: string; to: string; conditions?: Condition[]; hasExitTime?: boolean; exitTime?: number; duration?: number };

type Value = number | string;

/** The value of a track at a time (keys sorted by time; colors mix, numbers interpolate). */
export function sampleTrack(track: Track, time: number): Value | undefined {
  const keys = track.keys;
  if (keys.length === 0) return undefined;
  if (time <= (keys[0] as [number, Value])[0]) return (keys[0] as [number, Value])[1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i] as [number, Value];
    if (time <= t1) {
      const [t0, v0] = keys[i - 1] as [number, Value];
      if (track.interpolation === "step") return v0;
      const k = ease(t1 > t0 ? (time - t0) / (t1 - t0) : 1, track.interpolation ?? "linear", track.interpolation && track.interpolation !== "linear" ? "inOut" : "in");
      return mix(v0, v1, k);
    }
  }
  return (keys.at(-1) as [number, Value])[1];
}

function mix(a: Value, b: Value, k: number): Value {
  if (typeof a === "number" && typeof b === "number") return a + (b - a) * k;
  if (typeof a === "string" && typeof b === "string" && a.startsWith("#") && b.startsWith("#")) return mixColor(a, b, k);
  return k < 0.5 ? a : b;
}

/**
 * Plays animation clips through a state machine (Unity's Animator with an AnimatorController). States
 * play clips (keyframed tracks that call any component's action, such as transform's setRotation with rz,
 * or shape-renderer's setSprite with frame) or 1D blend trees; transitions fire on parameter conditions
 * (floats, ints, bools, triggers) and exit times, and cross-fade. Clip events call actions at their time.
 *
 * @tags animation, unity
 */
export class Animator extends Component {
  /** Clips by name (the AnimationClips the states use). */
  clips: Record<string, Clip> = {};
  states: AnimatorState[] = [];
  transitions: Transition[] = [];
  /** Parameters and their starting values (numbers or booleans; triggers are booleans reset when used). */
  parameters: Record<string, number | boolean> = {};
  /** The state played first (default: the first state). */
  defaultState = "";
  /** Playback speed (Animator.speed). */
  speed = 1;
  /** Sent when a state starts and ends: { sender, state }. */
  onStateEnter: Handler | null = null;
  onStateExit: Handler | null = null;

  #state = "";
  #time = 0;
  #from: { state: string; time: number } | null = null;
  #fade = 0;
  #fadeTime = 0;
  #triggers = new Set<string>();

  start(): void {
    this.#enter(this.defaultState || this.states[0]?.name || "", 0);
    this.#apply();
  }

  update(dt: number): void {
    if (!this.#state || dt === 0) return;
    const state = this.#stateNamed(this.#state);
    const step = dt * this.speed * (state?.speed ?? 1);
    const before = this.#time;
    this.#time += step;
    this.#fireEvents(this.#state, before, this.#time);
    if (this.#from) {
      this.#from.time += step;
      this.#fadeTime += dt;
      if (this.#fadeTime >= this.#fade) this.#from = null;
    }
    this.#checkTransitions();
    this.#apply();
  }

  setFloat({ name, value }: { name: string; value: number }): void {
    this.parameters[name] = value;
  }

  setInteger({ name, value }: { name: string; value: number }): void {
    this.parameters[name] = Math.round(value);
  }

  setBool({ name, value }: { name: string; value: boolean }): void {
    this.parameters[name] = value;
  }

  setTrigger({ name }: { name: string }): void {
    this.#triggers.add(name);
    this.parameters[name] = true;
  }

  resetTrigger({ name }: { name: string }): void {
    this.#triggers.delete(name);
    this.parameters[name] = false;
  }

  /** Jump to a state (Play), at a normalized time (0–1). */
  play({ state, normalizedTime = 0 }: { state: string; normalizedTime?: number }): void {
    this.#enter(state, normalizedTime * this.#duration(state), 0);
    this.#apply();
  }

  /** Cross-fade to a state over seconds (CrossFade). */
  crossFade({ state, duration = 0.25 }: { state: string; duration?: number }): void {
    this.#enter(state, 0, duration);
  }

  /**
   * Answer the current state.
   * @replies state: string - The state's name.
   * @replies normalizedTime: number - Time in the state, in loops (1 = one clip length).
   * @replies parameters: Record<string, number | boolean> - Parameter values.
   * @replies inTransition: boolean - Cross-fading.
   */
  getState({ reply }: { reply?: Reply }): void {
    const d = this.#duration(this.#state);
    this.reply(reply, { state: this.#state, normalizedTime: d > 0 ? this.#time / d : 0, parameters: { ...this.parameters }, inTransition: this.#from !== null });
  }

  #stateNamed(name: string): AnimatorState | undefined {
    return this.states.find((s) => s.name === name);
  }

  /** The clips a state plays now, with weights (one clip, or the two blend-tree clips around the parameter). */
  #clipsOf(name: string): { clip: Clip; weight: number }[] {
    const motion = this.#stateNamed(name)?.motion;
    if (motion === undefined) return [];
    if (typeof motion === "string") return this.clips[motion] ? [{ clip: this.clips[motion] as Clip, weight: 1 }] : [];
    const value = Number(this.parameters[motion.blend] ?? 0);
    const sorted = [...motion.clips].sort((a, b) => a.threshold - b.threshold);
    const get = (n: string) => this.clips[n];
    if (sorted.length === 0) return [];
    if (value <= (sorted[0] as { threshold: number }).threshold) return get(sorted[0]!.clip) ? [{ clip: get(sorted[0]!.clip)!, weight: 1 }] : [];
    for (let i = 1; i < sorted.length; i++) {
      const [a, b] = [sorted[i - 1]!, sorted[i]!];
      if (value <= b.threshold) {
        const k = (value - a.threshold) / (b.threshold - a.threshold || 1);
        return [...(get(a.clip) ? [{ clip: get(a.clip)!, weight: 1 - k }] : []), ...(get(b.clip) ? [{ clip: get(b.clip)!, weight: k }] : [])];
      }
    }
    const last = sorted.at(-1)!;
    return get(last.clip) ? [{ clip: get(last.clip)!, weight: 1 }] : [];
  }

  #duration(name: string): number {
    const clips = this.#clipsOf(name);
    return clips.reduce((s, c) => s + c.clip.duration * c.weight, 0) || (clips[0]?.clip.duration ?? 0);
  }

  #clipTime(clip: Clip, time: number, stateDuration: number): number {
    // Blended clips share a normalized time so their cycles stay in step.
    const n = stateDuration > 0 ? time / stateDuration : 0;
    const t = n * clip.duration;
    return clip.loop ? t % clip.duration : Math.min(t, clip.duration);
  }

  /** Values of every animated (target, action, property) for a state at a time. */
  #values(name: string, time: number): Map<string, { target: Address; action: string; property: string; value: Value }> {
    const out = new Map<string, { target: Address; action: string; property: string; value: Value }>();
    const d = this.#duration(name);
    const weights = new Map<string, number>();
    for (const { clip, weight } of this.#clipsOf(name)) {
      const t = this.#clipTime(clip, time, d);
      for (const track of clip.tracks) {
        const value = sampleTrack(track, t);
        if (value === undefined) continue;
        const target = track.target ?? { component: "transform" };
        const key = `${target.thing ?? ""}/${target.component}|${track.action}|${track.property}`;
        const before = out.get(key);
        const w = weights.get(key) ?? 0;
        // Weighted mix with what earlier clips gave for the same property.
        const merged = before ? mix(before.value, value, weight / (w + weight || 1)) : value;
        out.set(key, { target, action: track.action, property: track.property, value: merged });
        weights.set(key, w + weight);
      }
    }
    return out;
  }

  #apply(): void {
    if (!this.#state) return;
    const now = this.#values(this.#state, this.#time);
    if (this.#from && this.#fade > 0) {
      const k = Math.min(1, this.#fadeTime / this.#fade);
      for (const [key, old] of this.#values(this.#from.state, this.#from.time)) {
        const cur = now.get(key);
        now.set(key, cur ? { ...cur, value: mix(old.value, cur.value, k) } : old);
      }
    }
    // One message per (target, action), with every animated property in it.
    const grouped = new Map<string, { target: Address; action: string; payload: Record<string, Value> }>();
    for (const v of now.values()) {
      const key = `${v.target.thing ?? ""}/${v.target.component}|${v.action}`;
      const g = grouped.get(key) ?? { target: v.target, action: v.action, payload: {} };
      g.payload[v.property] = v.value;
      grouped.set(key, g);
    }
    for (const g of grouped.values()) this.send(g.target, g.action, g.payload);
  }

  #enter(name: string, time: number, fade = 0): void {
    if (!this.#stateNamed(name)) return;
    const send = (h: Handler | null, event: string, state: string) => fire((to, a, p) => this.send(to, a, p), h, event, { sender: this.thingId, state });
    if (this.#state) send(this.onStateExit, "onStateExit", this.#state);
    this.#from = fade > 0 && this.#state ? { state: this.#state, time: this.#time } : null;
    this.#fade = fade;
    this.#fadeTime = 0;
    this.#state = name;
    this.#time = time;
    send(this.onStateEnter, "onStateEnter", name);
  }

  #holds(c: Condition): boolean {
    const v = this.parameters[c.parameter];
    switch (c.mode) {
      case "if":
        return v === true || (typeof v === "number" && v !== 0);
      case "ifNot":
        return !v;
      case "greater":
        return Number(v ?? 0) > (c.threshold ?? 0);
      case "less":
        return Number(v ?? 0) < (c.threshold ?? 0);
      case "equals":
        return Number(v ?? 0) === (c.threshold ?? 0);
      case "notEqual":
        return Number(v ?? 0) !== (c.threshold ?? 0);
    }
  }

  #checkTransitions(): void {
    const d = this.#duration(this.#state);
    const normalized = d > 0 ? this.#time / d : 0;
    for (const t of this.transitions) {
      if (t.from !== this.#state && !(t.from === "Any" && t.to !== this.#state)) continue;
      if (t.hasExitTime && normalized < (t.exitTime ?? 1)) continue;
      const conditions = t.conditions ?? [];
      if (!t.hasExitTime && conditions.length === 0) continue;
      if (!conditions.every((c) => this.#holds(c))) continue;
      for (const c of conditions) if (this.#triggers.has(c.parameter)) this.resetTrigger({ name: c.parameter });
      this.#enter(t.to, 0, t.duration ?? 0);
      return;
    }
  }

  #fireEvents(name: string, from: number, to: number): void {
    const d = this.#duration(name);
    for (const { clip } of this.#clipsOf(name)) {
      for (const e of clip.events ?? []) {
        const scale = d > 0 ? clip.duration / d : 1;
        const [a, b] = [from * scale, to * scale];
        // Event times repeat every cycle for looping clips.
        const cycles = clip.loop && clip.duration > 0 ? Math.floor(b / clip.duration) - Math.floor(a / clip.duration) : 0;
        const at = (t: number) => (clip.loop && clip.duration > 0 ? t % clip.duration : t);
        const crossed = cycles > 0 ? at(a) < e.time || e.time <= at(b) : a < e.time && e.time <= b;
        if (crossed) this.send(e.target ?? { component: "*" }, e.action, { ...e.payload, sender: this.thingId, time: e.time });
      }
    }
  }
}

export default Animator;
