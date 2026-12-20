// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { type AudioFilter, AudioMixer, type AudioSourceDef, type ListenerDef, normalizeSource, type ReverbZoneDef, spatialMix, type Vec3 } from "../../interfaces/audio.js";

/* The small part of the Web Audio API this component uses, so tests can pass a stand-in. */
type Param = { value: number; setTargetAtTime?(v: number, t: number, c: number): void };
export type AudioNodeLike = { connect(n: AudioNodeLike): unknown; disconnect(): void };
type BufferLike = { duration: number; getChannelData(c: number): Float32Array };
type BufferSourceLike = AudioNodeLike & { buffer: BufferLike | null; loop: boolean; playbackRate: Param; onended: (() => void) | null; start(when?: number, offset?: number): void; stop(): void };
export type AudioContextLike = {
  state: string;
  currentTime: number;
  sampleRate: number;
  destination: AudioNodeLike;
  resume(): Promise<void>;
  close(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<BufferLike>;
  createBuffer(channels: number, length: number, rate: number): BufferLike;
  createBufferSource(): BufferSourceLike;
  createGain(): AudioNodeLike & { gain: Param };
  createStereoPanner(): AudioNodeLike & { pan: Param };
  createBiquadFilter(): AudioNodeLike & { type: string; frequency: Param; Q: Param };
  createDelay(max?: number): AudioNodeLike & { delayTime: Param };
  createWaveShaper(): AudioNodeLike & { curve: Float32Array | null };
  createConvolver(): AudioNodeLike & { buffer: BufferLike | null };
};

type Voice = { node: BufferSourceLike };
type Chain = { gain: AudioNodeLike & { gain: Param }; panner: AudioNodeLike & { pan: Param }; input: AudioNodeLike; nodes: AudioNodeLike[]; filters: string; voice?: Voice };

/** Read a clip URL into bytes: data: URLs are decoded here (so file:// pages work offline), others are fetched. */
async function load(url: string): Promise<ArrayBuffer> {
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(url);
  if (!m) return (await fetch(url)).arrayBuffer();
  const text = m[1] ? atob(m[2] ?? "") : decodeURIComponent(m[2] ?? "");
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 255;
  return bytes.buffer;
}

/**
 * Plays sounds with the Web Audio API (implements audio). Each source is a chain: clip → its filters →
 * gain → stereo pan → its mixer group → master, and the master also feeds a room reverb whose amount
 * follows the reverb zones around the listener. Distance fading and panning are worked out the same way
 * audio-memory does, every frame. Browsers start audio only after a user gesture, so the output resumes on
 * the first pointer or key press.
 *
 * @implements audio
 * @tags audio, browser
 */
export class AudioWebaudio extends Component {
  /** Makes the audio context; null uses the browser's AudioContext. */
  createContext: (() => AudioContextLike) | null = null;

  readonly #mix = new AudioMixer();
  #ctx: AudioContextLike | null = null;
  #master: (AudioNodeLike & { gain: Param }) | null = null;
  #reverbWet: (AudioNodeLike & { gain: Param }) | null = null;
  #reverbDecay = 0;
  #groups = new Map<string, AudioNodeLike & { gain: Param }>();
  #chains = new Map<string, Chain>();
  #buffers = new Map<string, Promise<BufferLike | null>>();
  #unlock = (): void => void this.#ctx?.resume().catch(() => undefined);

  start(): void {
    const make = this.createContext ?? (() => new (globalThis as unknown as { AudioContext: new () => AudioContextLike }).AudioContext());
    try {
      this.#ctx = make();
    } catch {
      this.#ctx = null;
      return;
    }
    const ctx = this.#ctx;
    this.#master = ctx.createGain();
    this.#master.gain.value = 1;
    this.#master.connect(ctx.destination);
    this.#reverbWet = ctx.createGain();
    this.#reverbWet.gain.value = 0;
    this.#reverbWet.connect(ctx.destination);
    const doc = (globalThis as { document?: { addEventListener(e: string, f: () => void, o?: object): void } }).document;
    doc?.addEventListener("pointerdown", this.#unlock, { capture: true });
    doc?.addEventListener("keydown", this.#unlock, { capture: true });
  }

  destroy(): void {
    const doc = (globalThis as { document?: { removeEventListener(e: string, f: () => void, o?: object): void } }).document;
    doc?.removeEventListener("pointerdown", this.#unlock, { capture: true });
    doc?.removeEventListener("keydown", this.#unlock, { capture: true });
    for (const id of [...this.#chains.keys()]) this.#drop(id);
    void this.#ctx?.close().catch(() => undefined);
    this.#ctx = null;
  }

  update(dt: number): void {
    for (const s of this.#mix.advance(dt)) {
      this.#stopVoice(s.def.id);
      if (s.to) this.send(s.to as ResolvedAddress, "onSourceEnded", { id: s.def.id });
    }
    if (!this.#ctx) return;
    if (this.#master) this.#master.gain.value = this.#mix.volume;
    for (const [id, chain] of this.#chains) {
      const s = this.#mix.sources.get(id);
      if (!s) continue;
      // The group's volume is applied by its own gain node, so the chain leaves it out.
      const { gain, pan } = spatialMix(s.def, this.#mix.listener);
      chain.gain.gain.value = gain;
      chain.panner.pan.value = pan;
    }
    for (const [group, node] of this.#groups) node.gain.value = this.#mix.groups.get(group) ?? 1;
    const reverb = this.#mix.reverb();
    if (this.#reverbWet) this.#reverbWet.gain.value = reverb.wet;
    if (reverb.wet > 0 && reverb.decay !== this.#reverbDecay) this.#setRoom(reverb.decay);
  }

  setSource({ source, to }: { source: AudioSourceDef; to?: ResolvedAddress }): void {
    const def = normalizeSource(source);
    const state = this.#mix.setSource(def, to);
    if (!this.#ctx) return;
    const chain = this.#chains.get(def.id) ?? this.#chain(def);
    const filters = JSON.stringify(def.filters);
    if (chain.filters !== filters) this.#refilter(chain, def.filters);
    if (chain.voice) {
      chain.voice.node.loop = def.loop;
      chain.voice.node.playbackRate.value = def.pitch;
    }
    void this.#buffer(def.clip).then((b) => {
      if (b && state.def.clipLength === undefined && this.#mix.sources.get(def.id) === state) state.def.clipLength = b.duration;
    });
  }
  removeSource({ id }: { id: string }): void {
    this.#mix.sources.delete(id);
    this.#drop(id);
  }
  play({ id, time = 0 }: { id: string; time?: number }): void {
    const s = this.#mix.sources.get(id);
    if (!s) return;
    Object.assign(s, { playing: true, time });
    this.#startVoice(id, time);
  }
  /** Continue a paused source from where it stopped (UnPause). */
  resume({ id }: { id: string }): void {
    const s = this.#mix.sources.get(id);
    if (s && !s.playing) this.play({ id, time: s.time });
  }
  pause({ id }: { id: string }): void {
    const s = this.#mix.sources.get(id);
    if (!s) return;
    s.playing = false;
    this.#stopVoice(id);
  }
  stop({ id }: { id: string }): void {
    const s = this.#mix.sources.get(id);
    if (!s) return;
    Object.assign(s, { playing: false, time: 0 });
    this.#stopVoice(id);
  }
  playOneShot({ clip, volume = 1, position, group = "master" }: { clip: string; volume?: number; position?: Vec3; group?: string }): void {
    this.#mix.oneShots += 1;
    const ctx = this.#ctx;
    if (!ctx) return;
    const def = normalizeSource({ id: "~oneshot", clip, volume, group, ...(position ? { position, spatialBlend: 1, minDistance: 1, maxDistance: 50 } : {}) });
    const { gain, pan } = spatialMix(def, this.#mix.listener);
    void this.#buffer(clip).then((buffer) => {
      if (!buffer || !this.#ctx) return;
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      const g = ctx.createGain();
      g.gain.value = gain;
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node.connect(g);
      g.connect(p);
      p.connect(this.#group(group));
      node.onended = () => [node, g, p].forEach((n) => n.disconnect());
      node.start();
    });
  }
  setListener({ listener }: { listener: ListenerDef }): void {
    this.#mix.listener = { ...listener };
  }
  setReverbZone({ zone }: { zone: ReverbZoneDef }): void {
    this.#mix.zones.set(zone.id, { ...zone });
  }
  removeReverbZone({ id }: { id: string }): void {
    this.#mix.zones.delete(id);
  }
  setVolume({ volume }: { volume: number }): void {
    this.#mix.volume = volume;
  }
  setGroupVolume({ group, volume }: { group: string; volume: number }): void {
    this.#mix.groups.set(group, volume);
  }

  /**
   * Answer a source's state and mix.
   * @replies playing: boolean - Playing.
   * @replies time: number - Seconds played.
   * @replies gain: number - Effective gain.
   * @replies pan: number - −1 … 1.
   */
  getSource({ id, reply }: { id: string; reply?: Reply }): void {
    const s = this.#mix.sources.get(id);
    if (!s) return this.reply(reply, { error: `no audio source ${id}` });
    this.reply(reply, { playing: s.playing, time: s.time, ...this.#mix.mix(id) });
  }

  /**
   * Answer how many sources there are and play.
   * @replies sources: number - Sources.
   * @replies playing: number - Playing sources.
   * @replies oneShots: number - One-shots played so far.
   * @replies reverb: number - Reverb wet at the listener.
   * @replies running: boolean - The audio context is running (not waiting for a user gesture).
   */
  getStats({ reply }: { reply?: Reply }): void {
    this.reply(reply, this.#mix.stats(this.#ctx?.state === "running"));
  }

  #group(name: string): AudioNodeLike {
    const ctx = this.#ctx as AudioContextLike;
    let node = this.#groups.get(name);
    if (!node) {
      node = ctx.createGain();
      node.gain.value = this.#mix.groups.get(name) ?? 1;
      node.connect(this.#master as AudioNodeLike);
      if (this.#reverbWet) node.connect(this.#reverbIn());
      this.#groups.set(name, node);
    }
    return node;
  }

  #room: (AudioNodeLike & { buffer: BufferLike | null }) | null = null;
  #reverbIn(): AudioNodeLike {
    if (!this.#room) {
      this.#room = (this.#ctx as AudioContextLike).createConvolver();
      this.#room.connect(this.#reverbWet as AudioNodeLike);
      this.#setRoom(1.5);
    }
    return this.#room;
  }
  #setRoom(decay: number): void {
    this.#reverbDecay = decay;
    if (this.#room && this.#ctx) this.#room.buffer = this.#impulse(decay);
  }

  /** A stereo impulse response of fading noise: a room whose echo lasts `decay` seconds. */
  #impulse(decay: number): BufferLike {
    const ctx = this.#ctx as AudioContextLike;
    const length = Math.max(1, Math.floor(ctx.sampleRate * Math.max(0.05, decay)));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    let seed = 12345;
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        data[i] = ((seed / 0x7fffffff) * 2 - 1) * (1 - i / length) ** 3;
      }
    }
    return buffer;
  }

  #chain(def: AudioSourceDef): Chain {
    const ctx = this.#ctx as AudioContextLike;
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    gain.connect(panner);
    panner.connect(this.#group(def.group));
    const chain: Chain = { gain, panner, input: gain, nodes: [], filters: "[]" };
    this.#chains.set(def.id, chain);
    return chain;
  }

  #refilter(chain: Chain, filters: AudioFilter[]): void {
    const ctx = this.#ctx as AudioContextLike;
    for (const n of chain.nodes) n.disconnect();
    chain.nodes = [];
    let last: AudioNodeLike | null = null;
    let first: AudioNodeLike | null = null;
    const append = (input: AudioNodeLike, output: AudioNodeLike = input) => {
      if (last) last.connect(input);
      else first = input;
      last = output;
    };
    for (const f of filters) {
      if (f.kind === "lowpass" || f.kind === "highpass") {
        const b = ctx.createBiquadFilter();
        b.type = f.kind;
        b.frequency.value = f.cutoff;
        b.Q.value = f.resonance ?? 1;
        chain.nodes.push(b);
        append(b);
      } else if (f.kind === "distortion") {
        const w = ctx.createWaveShaper();
        const k = Math.max(0, f.level) * 100;
        const curve = new Float32Array(256);
        for (let i = 0; i < 256; i++) {
          const x = (i / 255) * 2 - 1;
          curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
        }
        w.curve = curve;
        chain.nodes.push(w);
        append(w);
      } else if (f.kind === "echo" || f.kind === "reverb") {
        // echo and reverb: dry + wet mix around a delay line with feedback, or a convolver.
        const input = ctx.createGain();
        const out = ctx.createGain();
        const wet = ctx.createGain();
        wet.gain.value = f.wet ?? 0.5;
        input.connect(out);
        if (f.kind === "echo") {
          const delay = ctx.createDelay(5);
          delay.delayTime.value = f.delay;
          const feedback = ctx.createGain();
          feedback.gain.value = Math.min(0.95, f.decay);
          input.connect(delay);
          delay.connect(feedback);
          feedback.connect(delay);
          delay.connect(wet);
          chain.nodes.push(delay, feedback);
        } else {
          const conv = ctx.createConvolver();
          conv.buffer = this.#impulse(f.decay);
          input.connect(conv);
          conv.connect(wet);
          chain.nodes.push(conv);
        }
        wet.connect(out);
        chain.nodes.push(input, out, wet);
        append(input, out);
      }
    }
    chain.filters = JSON.stringify(filters);
    if (last) (last as AudioNodeLike).connect(chain.gain);
    chain.input = first ?? chain.gain;
    if (chain.voice) {
      chain.voice.node.disconnect();
      chain.voice.node.connect(chain.input);
    }
  }

  #buffer(url: string): Promise<BufferLike | null> {
    let p = this.#buffers.get(url);
    if (!p) {
      const ctx = this.#ctx;
      p = ctx && url ? load(url).then((data) => ctx.decodeAudioData(data)).catch(() => null) : Promise.resolve(null);
      this.#buffers.set(url, p);
    }
    return p;
  }

  #startVoice(id: string, time: number): void {
    this.#stopVoice(id);
    const s = this.#mix.sources.get(id);
    const ctx = this.#ctx;
    if (!s || !ctx) return;
    void this.#buffer(s.def.clip).then((buffer) => {
      const chain = this.#chains.get(id);
      const now = this.#mix.sources.get(id);
      if (!buffer || !chain || !now?.playing || chain.voice) return;
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.loop = now.def.loop;
      node.playbackRate.value = now.def.pitch;
      node.connect(chain.input);
      node.start(0, Math.min(time, Math.max(0, buffer.duration - 1e-3)));
      chain.voice = { node };
    });
  }

  #stopVoice(id: string): void {
    const chain = this.#chains.get(id);
    if (!chain?.voice) return;
    const { node } = chain.voice;
    delete chain.voice;
    node.onended = null;
    try {
      node.stop();
    } catch {
      /* not started yet */
    }
    node.disconnect();
  }

  #drop(id: string): void {
    this.#stopVoice(id);
    const chain = this.#chains.get(id);
    if (!chain) return;
    for (const n of [...chain.nodes, chain.gain, chain.panner]) n.disconnect();
    this.#chains.delete(id);
  }
}

export default AudioWebaudio;
