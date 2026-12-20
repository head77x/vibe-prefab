// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import { uiClient } from "../../interfaces/ui.js";

/**
 * Shows how far along something is (Delphi's TProgressBar; style "marquee" for an unknown amount, and
 * "spinner" for TActivityIndicator).
 *
 * @tags ui, control, vcl, win32, win10
 */
export class Progress extends Component {
  min = 0;
  max = 100;
  position = 0;
  /** How far stepIt moves (Step). */
  step = 10;
  style: "normal" | "marquee" | "spinner" = "normal";
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-progress" });
    this.#draw();
  }

  setPosition({ position }: { position: number }): void {
    this.position = Math.max(this.min, Math.min(this.max, position));
    this.#draw();
  }

  /** Move by delta (StepBy). */
  stepBy({ delta }: { delta: number }): void {
    this.setPosition({ position: this.position + delta });
  }

  /** Move by step (StepIt). */
  stepIt(): void {
    this.stepBy({ delta: this.step });
  }

  setStyle({ style }: { style: Progress["style"] }): void {
    this.style = style;
    this.#draw();
  }

  #draw(): void {
    const percent = this.max > this.min ? Math.round(((this.position - this.min) / (this.max - this.min)) * 100) : 0;
    this.#ui.attrs({ role: "progressbar", "aria-valuemin": String(this.min), "aria-valuemax": String(this.max), "aria-valuenow": this.style === "normal" ? String(this.position) : null, "data-percent": String(percent) });
    if (this.style === "spinner") return this.#ui.content([{ tag: "div", attrs: { class: "pc-spinner" } }]);
    this.#ui.content([{ tag: "progress", attrs: this.style === "marquee" ? {} : { max: String(this.max - this.min), value: String(this.position - this.min) } }]);
  }
}

export default Progress;
