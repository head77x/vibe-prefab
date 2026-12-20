// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * One choice of several (Delphi's TRadioButton). Radio buttons with the same group turn each other off when
 * the person picks one; only the picked one fires OnClick. For a list of choices with one state, use
 * radio-group.
 *
 * @tags ui, control, vcl, standard
 */
export class RadioButton extends Component {
  caption = "RadioButton";
  checked = false;
  /** Buttons with the same group exclude each other. */
  group = "radio";
  /** Sent when the person picks this one: { sender, checked }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("label", { class: "pc-check" });
    this.#draw();
    this.#ui.listen("change", this.#me(), "uiEvent");
  }

  setChecked({ checked }: { checked: boolean }): void {
    this.checked = checked;
    this.#ui.setValue({ checked });
  }

  setCaption({ caption }: { caption: string }): void {
    this.caption = caption;
    this.#draw();
  }

  /** From the ui: picked. */
  uiEvent(e: UiEvent): void {
    this.checked = e.checked ?? true;
    if (this.checked) fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, checked: true });
  }

  #draw(): void {
    const attrs: Record<string, string> = { type: "radio", name: this.group };
    if (this.checked) attrs.checked = "";
    this.#ui.content([{ tag: "input", attrs }, { tag: "span", text: this.caption }]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default RadioButton;
