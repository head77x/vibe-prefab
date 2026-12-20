// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import { type Controls, idleControls, type InputReadRequest, normalizeMove } from "../../interfaces/input.js";

export type ScriptedFrame = { move?: { x?: number; y?: number }; fire?: boolean; start?: boolean; pause?: boolean };

/** Input that replays a fixed list of controls, one frame per tick. Implements the input interface; for tests, demos, and replays. */
export class InputScripted extends Component {
  /** Controls per tick. Missing fields are idle; after the last frame, controls are idle. */
  frames: ScriptedFrame[] = [];

  #tick = -1;
  #current: Controls = idleControls();

  update(): void {
    this.#tick++;
    const frame = this.frames[this.#tick];
    this.#current = frame
      ? { move: normalizeMove(frame.move?.x ?? 0, frame.move?.y ?? 0), fire: frame.fire ?? false, start: frame.start ?? false, pause: frame.pause ?? false }
      : idleControls();
  }

  read({ reply }: InputReadRequest): void {
    this.reply(reply, { controls: structuredClone(this.#current) });
  }
}

export default InputScripted;
