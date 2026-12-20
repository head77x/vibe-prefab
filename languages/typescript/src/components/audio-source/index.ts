// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { AudioFilter, AudioSourceDef, Vec3 } from "../../interfaces/audio.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { assetUrls } from "../asset-library/index.js";
import type { Pose } from "../transform/index.js";

/**
 * Plays a sound from the Thing (Unity's AudioSource, with its filter components folded in as `filters`:
 * AudioLowPassFilter, AudioHighPassFilter, AudioEchoFilter, AudioDistortionFilter, AudioReverbFilter).
 * With spatialBlend 1 the sound comes from the Thing's position, fading between minDistance and
 * maxDistance; with 0 it plays flat. It follows the transform while it moves.
 *
 * @tags audio, unity
 */
export class AudioSource extends Component {
  /** The sound: a URL, a data: URL, or an "asset:<id>" reference resolved through assets. */
  clip = "";
  volume = 1;
  /** Playback speed (and so pitch); 2 is an octave up. */
  pitch = 1;
  loop = false;
  mute = false;
  playOnAwake = true;
  /** 0: 2D (flat), 1: 3D (positioned). */
  spatialBlend = 0;
  minDistance = 1;
  maxDistance = 500;
  rolloff: "linear" | "logarithmic" = "logarithmic";
  /** The mixer group it plays through (AudioMixerGroup). */
  group = "master";
  filters: AudioFilter[] = [];
  /** Seconds, when known in advance (otherwise the audio output finds it). */
  clipLength = 0;
  /** Called when a clip that does not loop finishes: onEnded({ sender }). */
  onEnded: Handler | null = null;
  audio: Address = { thing: "audio", component: "audio" };
  transform: Address = { component: "transform" };
  /** The asset library that resolves "asset:<id>" clips. */
  assets: Address | null = { thing: "assets", component: "assets" };

  readonly #assets = assetUrls((to, action, payload) => this.send(to, action, payload), () => this.assets, (action) => this.replyTo(action));
  #oneShots: { clip: string; volume: number }[] = [];
  #position: Vec3 = [0, 0, 0];
  #ready = false;
  #playing = false;

  start(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  update(): void {
    if (this.spatialBlend > 0) this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  destroy(): void {
    this.send(this.audio, "removeSource", { id: this.#id });
  }

  /** From the transform: where the sound comes from. */
  onPose({ x, y, z }: Pose): void {
    const moved = x !== this.#position[0] || y !== this.#position[1] || z !== this.#position[2];
    this.#position = [x, y, z];
    if (!this.#ready) {
      this.#ready = true;
      this.#register();
      if (this.playOnAwake && this.clip) this.play({});
    } else if (moved) this.#register();
  }

  play({ time = 0 }: { time?: number }): void {
    this.#playing = true;
    if (!this.#ready || this.#waiting) return;
    this.send(this.audio, "play", { id: this.#id, time });
  }
  pause(): void {
    this.#playing = false;
    this.send(this.audio, "pause", { id: this.#id });
  }
  /** Continue after pause (UnPause). */
  unpause(): void {
    this.#playing = true;
    this.send(this.audio, "resume", { id: this.#id });
  }
  stop(): void {
    this.#playing = false;
    this.send(this.audio, "stop", { id: this.#id });
  }

  /** Play a clip once on top of whatever plays (PlayOneShot), from this Thing's position when 3D. */
  playOneShot({ clip, volume = 1 }: { clip?: string; volume?: number }): void {
    const url = this.#assets.url(clip ?? this.clip);
    if (!url) return void this.#oneShots.push({ clip: clip ?? this.clip, volume });
    this.send(this.audio, "playOneShot", { clip: url, volume: volume * this.volume, group: this.group, ...(this.spatialBlend > 0 ? { position: this.#position } : {}) });
  }

  /** Change any properties (volume, pitch, mute, filters, clip…); a new clip restarts if it was playing. */
  setProps(props: Partial<Pick<AudioSource, "clip" | "volume" | "pitch" | "loop" | "mute" | "spatialBlend" | "minDistance" | "maxDistance" | "rolloff" | "group" | "filters" | "clipLength">>): void {
    const clipChanged = props.clip !== undefined && props.clip !== this.clip;
    Object.assign(this, props);
    if (!this.#ready) return;
    this.#register();
    if (clipChanged && this.#playing && !this.#waiting) this.play({});
  }

  /**
   * Answer whether it plays and how loud it is where the listener is.
   * @replies playing: boolean - Playing.
   * @replies time: number - Seconds played.
   * @replies gain: number - Effective gain.
   * @replies pan: number - −1 … 1.
   */
  getState({ reply }: { reply?: Reply }): void {
    if (reply) this.send(this.audio, "getSource", { id: this.#id, reply });
  }

  /** From the asset library: the URL behind an "asset:<id>" clip. A clip that was waiting to play starts now. */
  onAsset(answer: { urls?: Record<string, string> }): void {
    if (!this.#assets.answer(answer)) return;
    const shots = this.#oneShots;
    this.#oneShots = [];
    for (const shot of shots) this.playOneShot(shot);
    if (!this.#ready || !(answer.urls && this.clip in answer.urls)) return;
    this.#register();
    if (this.#playing) this.send(this.audio, "play", { id: this.#id, time: 0 });
  }

  /** From the audio output: the clip finished. */
  onSourceEnded(): void {
    this.#playing = false;
    fire((to, a, p) => this.send(to, a, p), this.onEnded, "onEnded", { sender: this.thingId });
  }

  /** The clip is an asset reference whose URL has not come back yet. */
  get #waiting(): boolean {
    return this.clip !== "" && this.#assets.url(this.clip) === "";
  }

  get #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }

  #register(): void {
    if (this.#waiting) return;
    const source: AudioSourceDef = {
      id: this.#id,
      clip: this.#assets.url(this.clip),
      volume: this.volume,
      pitch: this.pitch,
      loop: this.loop,
      mute: this.mute,
      spatialBlend: this.spatialBlend,
      minDistance: this.minDistance,
      maxDistance: this.maxDistance,
      rolloff: this.rolloff,
      position: this.#position,
      group: this.group,
      filters: this.filters,
      ...(this.clipLength > 0 ? { clipLength: this.clipLength } : {}),
    };
    this.send(this.audio, "setSource", { source, to: { thing: this.thingId, component: this.componentKey } });
  }
}

export default AudioSource;
