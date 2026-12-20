// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A thumb on a track that picks a number (Delphi's TTrackBar, TScrollBar, and FMX's TTrackBar).
 *
 * @tags ui, control, vcl, standard, win32
 */
export class Slider extends Component {
  min = 0;
  max = 10;
  position = 0;
  /** The step the thumb moves in (Frequency / SmallChange). */
  step = 1;
  orientation: "horizontal" | "vertical" = "horizontal";
  /** Sent as the position changes: { sender, position }. */
  onChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-slider" });
    this.#draw();
    this.#ui.listen("input", this.#me(), "uiEvent");
  }

  setPosition({ position }: { position: number }): void {
    this.position = this.#clamp(position);
    this.#ui.setValue({ value: String(this.position) });
  }

  setRange({ min = this.min, max = this.max, step = this.step }: { min?: number; max?: number; step?: number }): void {
    Object.assign(this, { min, max, step });
    this.position = this.#clamp(this.position);
    this.#draw();
  }

  /** From the ui: the thumb moved. */
  uiEvent(e: UiEvent): void {
    this.position = this.#clamp(Number(e.value));
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, position: this.position });
  }

  #clamp(v: number): number {
    return Number.isFinite(v) ? Math.max(this.min, Math.min(this.max, v)) : this.min;
  }

  #draw(): void {
    this.#ui.attrs({ "data-orientation": this.orientation });
    this.#ui.content([{ tag: "input", attrs: { type: "range", min: String(this.min), max: String(this.max), step: String(this.step), value: String(this.position), "aria-orientation": this.orientation } }]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Slider;
