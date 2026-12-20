// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Pose } from "../transform/index.js";

/** Room presets (AudioReverbPreset): echo length in seconds and how much of it is heard. */
export const REVERB_PRESETS: Record<string, { decay: number; wet: number }> = {
  room: { decay: 0.6, wet: 0.35 },
  hallway: { decay: 1.5, wet: 0.45 },
  cave: { decay: 3, wet: 0.6 },
  arena: { decay: 4.5, wet: 0.5 },
  underwater: { decay: 1.8, wet: 0.8 },
};

/**
 * Makes the space around the Thing echo (Unity's AudioReverbZone): while the listener is within
 * minDistance it hears the full reverb, fading out toward maxDistance. A preset sets decay and wet;
 * "custom" uses them as given.
 *
 * @tags audio, unity
 */
export class AudioReverbZone extends Component {
  preset: "custom" | "room" | "hallway" | "cave" | "arena" | "underwater" = "cave";
  minDistance = 10;
  maxDistance = 15;
  /** Echo length in seconds (custom). */
  decay = 1.5;
  /** How much echo (0–1, custom). */
  wet = 0.5;
  audio: Address = { thing: "audio", component: "audio" };
  transform: Address = { component: "transform" };

  #last = "";

  update(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  destroy(): void {
    this.send(this.audio, "removeReverbZone", { id: this.#id });
  }

  /** Change the preset, distances, or echo. */
  setProps(props: Partial<Pick<AudioReverbZone, "preset" | "minDistance" | "maxDistance" | "decay" | "wet">>): void {
    Object.assign(this, props);
  }

  /** From the transform: register the zone where the Thing is. */
  onPose({ x, y, z }: Pose): void {
    const room = REVERB_PRESETS[this.preset] ?? { decay: this.decay, wet: this.wet };
    const zone = { id: this.#id, position: [x, y, z], minDistance: this.minDistance, maxDistance: this.maxDistance, ...room };
    const key = JSON.stringify(zone);
    if (key === this.#last) return;
    this.#last = key;
    this.send(this.audio, "setReverbZone", { zone });
  }

  get #id(): string {
    return `${this.thingId}/${this.componentKey}`;
  }
}

export default AudioReverbZone;
