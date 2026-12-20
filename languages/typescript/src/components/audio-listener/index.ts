// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/audio.js";
import type { Pose } from "../transform/index.js";

/**
 * The ears of the scene (Unity's AudioListener): every frame it tells the audio output where it is and
 * which way it faces. It follows a camera (hearing from the camera, facing its target) when camera is set,
 * otherwise this Thing's transform with a fixed forward and up.
 *
 * @tags audio, unity
 */
export class AudioListener extends Component {
  /** Follow this camera's position and view direction; null follows the transform. */
  camera: Address | null = null;
  forward: Vec3 = [0, 0, -1];
  up: Vec3 = [0, 1, 0];
  /** Master volume (AudioListener.volume). */
  volume = 1;
  audio: Address = { thing: "audio", component: "audio" };
  transform: Address = { component: "transform" };

  #volume = -1;

  update(): void {
    if (this.camera) this.send(this.camera, "getView", { reply: this.replyTo("onView") });
    else this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
    if (this.volume !== this.#volume) {
      this.#volume = this.volume;
      this.send(this.audio, "setVolume", { volume: this.volume });
    }
  }

  /** Change the listener's volume, direction, or camera. */
  setProps(props: Partial<Pick<AudioListener, "camera" | "forward" | "up" | "volume">>): void {
    Object.assign(this, props);
  }

  /** From the transform. */
  onPose({ x, y, z }: Pose): void {
    this.send(this.audio, "setListener", { listener: { position: [x, y, z], forward: this.forward, up: this.up } });
  }

  /** From the camera: hear from where it is, facing what it looks at. */
  onView({ position, target }: { position: Vec3; target: Vec3 }): void {
    const f: Vec3 = [target[0] - position[0], target[1] - position[1], target[2] - position[2]];
    const n = Math.hypot(...f);
    const forward: Vec3 = n > 1e-9 ? [f[0] / n, f[1] / n, f[2] / n] : this.forward;
    // Looking straight down the up axis has no sideways direction, so use the camera's screen up instead.
    const up: Vec3 = Math.abs(forward[0] * this.up[0] + forward[1] * this.up[1] + forward[2] * this.up[2]) > 0.999 ? [0, 0, -1] : this.up;
    this.send(this.audio, "setListener", { listener: { position, forward, up } });
  }
}

export default AudioListener;
