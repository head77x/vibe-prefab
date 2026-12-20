// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * Picks a color (Delphi's TColorBox, TColorListBox, and TColorDialog). Colors are "#rrggbb".
 *
 * @tags ui, control, vcl, additional, dialogs
 */
export class ColorPicker extends Component {
  color = "#000000";
  /** Sent when a color is picked: { sender, color }. */
  onChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-color" });
    this.#ui.content([{ tag: "input", attrs: { type: "color", value: this.color, "aria-label": "Color" } }]);
    this.#ui.listen("input", this.#me(), "uiEvent");
  }

  setColor({ color }: { color: string }): void {
    this.color = color;
    this.#ui.setValue({ value: color });
  }

  /** From the ui: a color was picked. */
  uiEvent(e: UiEvent): void {
    this.color = e.value ?? this.color;
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, color: this.color });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default ColorPicker;
