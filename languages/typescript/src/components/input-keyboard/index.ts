// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import { type Controls, idleControls, type InputReadRequest, normalizeMove } from "../../interfaces/input.js";

/** Something keyboard events can be heard on, such as window. */
export type KeyboardTarget = {
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
};

type Control = "left" | "right" | "up" | "down" | "fire" | "start" | "pause";

const DEFAULT_BINDINGS: Record<string, Control> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  Space: "fire",
  KeyJ: "fire",
  KeyZ: "fire",
  Enter: "start",
  NumpadEnter: "start",
  KeyP: "pause",
  Escape: "pause",
};

/**
 * Keyboard input for browsers. Implements the input interface.
 * Default keys: arrows or WASD move, Space / J / Z fire, Enter starts, P / Escape pauses (KeyboardEvent.code, any layout).
 */
export class InputKeyboard extends Component {
  /** Where keyboard events are heard, usually window. null means globalThis. */
  target: KeyboardTarget | null = null;
  /** KeyboardEvent.code -> control ("left", "right", "up", "down", "fire", "start", "pause"). */
  bindings: Record<string, string> = { ...DEFAULT_BINDINGS };

  readonly #held = new Set<string>();
  #startPressed = false;
  #pausePressed = false;
  #current: Controls = idleControls();
  readonly #onDown = (event: Event) => {
    const { code, repeat } = event as KeyboardEvent;
    const control = this.bindings[code];
    if (!control) return;
    event.preventDefault();
    this.#held.add(control);
    if (!repeat && control === "start") this.#startPressed = true;
    if (!repeat && control === "pause") this.#pausePressed = true;
  };
  readonly #onUp = (event: Event) => {
    const control = this.bindings[(event as KeyboardEvent).code];
    if (control) this.#held.delete(control);
  };
  readonly #onBlur = () => this.#held.clear();

  start(): void {
    const target = this.#target();
    target.addEventListener("keydown", this.#onDown);
    target.addEventListener("keyup", this.#onUp);
    target.addEventListener("blur", this.#onBlur);
  }

  update(): void {
    const held = this.#held;
    this.#current = {
      move: normalizeMove((held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0), (held.has("up") ? 1 : 0) - (held.has("down") ? 1 : 0)),
      fire: held.has("fire"),
      start: this.#startPressed,
      pause: this.#pausePressed,
    };
    this.#startPressed = false;
    this.#pausePressed = false;
  }

  read({ reply }: InputReadRequest): void {
    this.reply(reply, { controls: structuredClone(this.#current) });
  }

  destroy(): void {
    const target = this.#target();
    target.removeEventListener("keydown", this.#onDown);
    target.removeEventListener("keyup", this.#onUp);
    target.removeEventListener("blur", this.#onBlur);
  }

  #target(): KeyboardTarget {
    return this.target ?? (globalThis as unknown as KeyboardTarget);
  }
}

export default InputKeyboard;
