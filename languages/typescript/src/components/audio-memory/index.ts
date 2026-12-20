// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { AudioMixer, type AudioSourceDef, type ListenerDef, normalizeSource, type ReverbZoneDef, type Vec3 } from "../../interfaces/audio.js";

/**
 * Plays sounds without making any (implements audio): it keeps the same sources, clocks, listener, reverb
 * zones, and mix as audio-webaudio, so tests and headless runs can check what would be heard. Clips end after
 * their clipLength (or the length given in clipLengths).
 *
 * @implements audio
 * @tags audio, test
 */
export class AudioMemory extends Component {
  /** Clip lengths in seconds by URL, for sources that do not say their clipLength. */
  clipLengths: Record<string, number> = {};
  /** Every one-shot played: { clip, volume, position, group }. */
  played: { clip: string; volume: number; position: Vec3 | null; group: string }[] = [];

  readonly #mix = new AudioMixer();

  update(dt: number): void {
    for (const s of this.#mix.advance(dt)) if (s.to) this.send(s.to as ResolvedAddress, "onSourceEnded", { id: s.def.id });
  }

  setSource({ source, to }: { source: AudioSourceDef; to?: ResolvedAddress }): void {
    const def = normalizeSource(source);
    const length = def.clipLength ?? this.clipLengths[def.clip];
    this.#mix.setSource(length === undefined ? def : { ...def, clipLength: length }, to);
  }
  removeSource({ id }: { id: string }): void {
    this.#mix.sources.delete(id);
  }
  play({ id, time = 0 }: { id: string; time?: number }): void {
    const s = this.#mix.sources.get(id);
    if (s) Object.assign(s, { playing: true, time });
  }
  /** Continue a paused source from where it stopped (UnPause). */
  resume({ id }: { id: string }): void {
    const s = this.#mix.sources.get(id);
    if (s) s.playing = true;
  }
  pause({ id }: { id: string }): void {
    const s = this.#mix.sources.get(id);
    if (s) s.playing = false;
  }
  stop({ id }: { id: string }): void {
    const s = this.#mix.sources.get(id);
    if (s) Object.assign(s, { playing: false, time: 0 });
  }
  playOneShot({ clip, volume = 1, position, group = "master" }: { clip: string; volume?: number; position?: Vec3; group?: string }): void {
    this.#mix.oneShots += 1;
    this.played.push({ clip, volume, position: position ?? null, group });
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
   * @replies running: boolean - Always true here.
   */
  getStats({ reply }: { reply?: Reply }): void {
    this.reply(reply, this.#mix.stats(true));
  }
}

export default AudioMemory;
