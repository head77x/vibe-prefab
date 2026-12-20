// SPDX-License-Identifier: Apache-2.0
import type { InterfaceDefinition } from "../schema.js";

/**
 * audio: plays sounds in a scene (Unity's audio engine). Sources, the listener, and reverb zones register
 * by message; sounds are URLs (or data: URLs, which work offline). 3D sources get quieter with distance
 * (between minDistance and maxDistance, linear or logarithmic rolloff) and pan by where they are relative
 * to the listener; spatialBlend mixes 2D (0) and 3D (1). Sources pass through their filters (low-pass,
 * high-pass, echo, distortion, reverb) and a mixer group (music, sfx…). Reverb zones add room echo while
 * the listener is inside them.
 *
 * Implementations: audio-webaudio (the Web Audio API, in browsers) and audio-memory (records and computes
 * the same mix without sound, for tests).
 */

export type Vec3 = [number, number, number];
export type AudioFilter =
  | { kind: "lowpass" | "highpass"; cutoff: number; resonance?: number }
  | { kind: "echo"; delay: number; decay: number; wet?: number }
  | { kind: "distortion"; level: number }
  | { kind: "reverb"; decay: number; wet?: number };
export type AudioSourceDef = {
  id: string;
  clip: string;
  volume: number;
  pitch: number;
  loop: boolean;
  mute: boolean;
  spatialBlend: number;
  minDistance: number;
  maxDistance: number;
  rolloff: "linear" | "logarithmic";
  position: Vec3;
  group: string;
  filters: AudioFilter[];
  /** Length in seconds when known (audio-memory uses it to end clips). */
  clipLength?: number;
};
export type ListenerDef = { position: Vec3; forward: Vec3; up: Vec3 };
export type ReverbZoneDef = { id: string; position: Vec3; minDistance: number; maxDistance: number; decay: number; wet: number };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How loud (0–1, before volume) a 3D source is at a distance (AudioRolloffMode). */
export function attenuation(distance: number, minDistance: number, maxDistance: number, rolloff: "linear" | "logarithmic"): number {
  if (distance <= minDistance) return 1;
  if (distance >= maxDistance) return rolloff === "linear" ? 0 : minDistance / maxDistance;
  return rolloff === "linear" ? 1 - (distance - minDistance) / (maxDistance - minDistance) : minDistance / distance;
}

/** The gain and stereo pan (−1 left … 1 right) a source has for a listener, with its volume, mute, and group volume. */
export function spatialMix(s: AudioSourceDef, l: ListenerDef, groupVolume = 1): { gain: number; pan: number } {
  const d = sub(s.position, l.position);
  const dist = len(d);
  const spatial = Math.max(0, Math.min(1, s.spatialBlend));
  const fade = attenuation(dist, s.minDistance, s.maxDistance, s.rolloff);
  const right = cross(l.forward, l.up);
  const r = len(right);
  const side = dist > 1e-9 && r > 1e-9 ? (d[0] * right[0] + d[1] * right[1] + d[2] * right[2]) / (dist * r) : 0;
  const gain = s.mute ? 0 : s.volume * groupVolume * ((1 - spatial) + spatial * fade);
  return { gain, pan: side * spatial || 0 };
}

/** How much of the strongest reverb zone the listener hears (0–1), and that zone's decay. */
export function reverbAt(zones: ReverbZoneDef[], listener: Vec3): { wet: number; decay: number } {
  let best = { wet: 0, decay: 1 };
  for (const z of zones) {
    const d = len(sub(listener, z.position));
    const k = d <= z.minDistance ? 1 : d >= z.maxDistance ? 0 : 1 - (d - z.minDistance) / (z.maxDistance - z.minDistance);
    if (k * z.wet > best.wet) best = { wet: k * z.wet, decay: z.decay };
  }
  return best;
}

const id = { type: "string", description: "Source or zone id.", required: true };
const reply = { type: "Reply", description: "Where to send the answer." };

export const audioInterface: InterfaceDefinition = {
  name: "audio",
  description:
    "Plays sounds in a scene: sources (clip, volume, pitch, loop, 3D position and rolloff, filters, mixer group), one listener, reverb zones, one-shot sounds, and group volumes. Sends a source's owner onSourceEnded when a clip that does not loop finishes.",
  actions: {
    setSource: { description: "Add or update a source (it keeps playing if it was).", payload: { source: { type: "AudioSourceDef", description: "The source.", required: true }, to: { type: "ResolvedAddress", description: "Who hears onSourceEnded." } } },
    removeSource: { description: "Stop and remove a source.", payload: { id } },
    play: { description: "Play a source from a time (seconds).", payload: { id, time: { type: "number", description: "Start time." } } },
    resume: { description: "Continue a paused source from where it stopped.", payload: { id } },
    pause: { description: "Pause a source.", payload: { id } },
    stop: { description: "Stop a source and rewind it.", payload: { id } },
    playOneShot: { description: "Play a clip once, not tied to a source (PlayOneShot / PlayClipAtPoint).", payload: { clip: { type: "string", description: "Sound URL.", required: true }, volume: { type: "number", description: "0–1." }, position: { type: "Vec3", description: "3D position (omit for 2D)." }, group: { type: "string", description: "Mixer group." } } },
    setListener: { description: "Where the listener is and faces.", payload: { listener: { type: "ListenerDef", description: "{ position, forward, up }", required: true } } },
    setReverbZone: { description: "Add or update a reverb zone.", payload: { zone: { type: "ReverbZoneDef", description: "The zone.", required: true } } },
    removeReverbZone: { description: "Remove a reverb zone.", payload: { id } },
    setVolume: { description: "Set the master volume (0–1).", payload: { volume: { type: "number", description: "0–1.", required: true } } },
    setGroupVolume: { description: "Set a mixer group's volume (0–1).", payload: { group: { type: "string", description: "Group.", required: true }, volume: { type: "number", description: "0–1.", required: true } } },
    getSource: {
      description: "Answer a source's state and its mix for the listener.",
      payload: { id, reply: { ...reply, required: true } },
      replies: { playing: { type: "boolean", description: "Playing." }, time: { type: "number", description: "Seconds played." }, gain: { type: "number", description: "Effective gain." }, pan: { type: "number", description: "−1 … 1." } },
    },
    getStats: {
      description: "Answer how many sources there are and play.",
      payload: { reply: { ...reply, required: true } },
      replies: { sources: { type: "number", description: "Sources." }, playing: { type: "number", description: "Playing sources." }, oneShots: { type: "number", description: "One-shots played so far." }, reverb: { type: "number", description: "Reverb wet at the listener." }, running: { type: "boolean", description: "The audio output is running (not waiting for a user gesture)." } },
    },
  },
};

type SourceState = { def: AudioSourceDef; to?: unknown; playing: boolean; time: number };

/**
 * The bookkeeping every audio implementation shares: sources and their play state and clock, the listener,
 * reverb zones, group volumes, and the mix each source has. Implementations keep one and add real output.
 */
export class AudioMixer {
  sources = new Map<string, SourceState>();
  zones = new Map<string, ReverbZoneDef>();
  groups = new Map<string, number>();
  listener: ListenerDef = { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] };
  oneShots = 0;
  /** Master volume. */
  volume = 1;

  setSource(def: AudioSourceDef, to?: unknown): SourceState {
    const old = this.sources.get(def.id);
    const state: SourceState = { def: { ...def }, ...(to !== undefined ? { to } : old?.to !== undefined ? { to: old.to } : {}), playing: old?.playing ?? false, time: old?.time ?? 0 };
    this.sources.set(def.id, state);
    return state;
  }

  mix(id: string): { gain: number; pan: number } {
    const s = this.sources.get(id);
    return s ? spatialMix(s.def, this.listener, (this.groups.get(s.def.group) ?? 1) * this.volume) : { gain: 0, pan: 0 };
  }

  /** Advance playing clocks by dt (times pitch). Answers the sources whose clip (of known length, not looping) ended. */
  advance(dt: number): SourceState[] {
    const ended: SourceState[] = [];
    for (const s of this.sources.values()) {
      if (!s.playing) continue;
      s.time += dt * Math.max(0, s.def.pitch);
      const length = s.def.clipLength;
      if (length === undefined || length <= 0) continue;
      if (s.def.loop) s.time %= length;
      else if (s.time >= length) {
        s.playing = false;
        s.time = 0;
        ended.push(s);
      }
    }
    return ended;
  }

  reverb(): { wet: number; decay: number } {
    return reverbAt([...this.zones.values()], this.listener.position);
  }

  stats(running: boolean) {
    let playing = 0;
    for (const s of this.sources.values()) if (s.playing) playing += 1;
    return { sources: this.sources.size, playing, oneShots: this.oneShots, reverb: this.reverb().wet, running };
  }
}

/** Fill a source's missing fields with Unity's defaults; throws on what cannot be played. */
export function normalizeSource(input: Partial<AudioSourceDef> & { id: string }): AudioSourceDef {
  if (typeof input?.id !== "string" || !input.id) throw new Error("audio source needs an id");
  const s: AudioSourceDef = {
    clip: "",
    volume: 1,
    pitch: 1,
    loop: false,
    mute: false,
    spatialBlend: 0,
    minDistance: 1,
    maxDistance: 500,
    rolloff: "logarithmic",
    position: [0, 0, 0],
    group: "master",
    filters: [],
    ...input,
  };
  if (typeof s.clip !== "string") throw new Error(`audio source ${s.id}: clip must be a URL`);
  if (!(s.minDistance > 0) || !(s.maxDistance > s.minDistance)) throw new Error(`audio source ${s.id}: needs 0 < minDistance < maxDistance`);
  for (const f of s.filters) if (!["lowpass", "highpass", "echo", "distortion", "reverb"].includes(f?.kind)) throw new Error(`audio source ${s.id}: unknown filter ${String(f?.kind)}`);
  return s;
}

export type Note = { hz: number; seconds: number; wave?: "sine" | "square" | "triangle" | "saw" | "noise"; volume?: number; glide?: number };

/**
 * Synthesize notes into an 8-bit mono WAV data: URL, so pages have sounds offline without audio files.
 * A note with hz 0 is a rest; glide slides the pitch to that many hz by the note's end. Each note fades
 * in and out briefly so it does not click.
 */
export function synthWav(notes: Note[], rate = 8000): string {
  const total = notes.reduce((n, note) => n + Math.floor(note.seconds * rate), 0);
  const bytes = new Uint8Array(44 + total);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + total, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, total, true);
  let at = 44;
  let seed = 22222;
  for (const note of notes) {
    const n = Math.floor(note.seconds * rate);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const hz = note.glide === undefined ? note.hz : note.hz + ((note.glide - note.hz) * i) / n;
      phase = (phase + hz / rate) % 1;
      const wave = note.wave ?? "sine";
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const v =
        note.hz <= 0 ? 0
        : wave === "square" ? (phase < 0.5 ? 1 : -1)
        : wave === "triangle" ? 1 - 4 * Math.abs(phase - 0.5)
        : wave === "saw" ? 2 * phase - 1
        : wave === "noise" ? (seed / 0x7fffffff) * 2 - 1
        : Math.sin(2 * Math.PI * phase);
      const fade = Math.min(1, i / 80, (n - i) / 200);
      bytes[at++] = 128 + Math.round(100 * (note.volume ?? 0.6) * v * fade);
    }
  }
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return `data:audio/wav;base64,${btoa(binary)}`;
}
