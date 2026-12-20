// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A box that is on or off (Delphi's TCheckBox; TToggleSwitch with kind "switch").
 *
 * @tags ui, control, vcl, standard, win10
 */
export class CheckBox extends Component {
  caption = "CheckBox";
  checked = false;
  /** "check" is a check box, "switch" a toggle switch. */
  kind: "check" | "switch" = "check";
  /** Sent when the person changes it, or on toggle: { sender, checked }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("label", { class: "pc-check" });
    this.#draw();
    this.#ui.listen("change", this.#me(), "uiEvent");
  }

  /** Set the state without firing OnClick. */
  setChecked({ checked }: { checked: boolean }): void {
    this.checked = checked;
    this.#ui.setValue({ checked });
  }

  /** Flip the state and fire OnClick. */
  toggle(): void {
    this.setChecked({ checked: !this.checked });
    this.#changed();
  }

  setCaption({ caption }: { caption: string }): void {
    this.caption = caption;
    this.#draw();
  }

  /** From the ui: the box was clicked. */
  uiEvent(e: UiEvent): void {
    this.checked = !!e.checked;
    this.#changed();
  }

  #changed(): void {
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, checked: this.checked });
  }

  #draw(): void {
    const attrs: Record<string, string> = { type: "checkbox" };
    if (this.kind === "switch") attrs.role = "switch";
    if (this.checked) attrs.checked = "";
    this.#ui.content([{ tag: "input", attrs }, { tag: "span", text: this.caption }]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default CheckBox;
