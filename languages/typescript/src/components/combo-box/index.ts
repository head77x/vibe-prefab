// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A drop-down list (Delphi's TComboBox and TComboBoxEx). Style "dropDownList" only picks from the items;
 * "dropDown" also lets the person type any text, suggesting the items.
 *
 * @tags ui, control, vcl, standard
 */
export class ComboBox extends Component {
  items: string[] = [];
  /** The picked item; -1 means none (or typed text that is not an item). */
  itemIndex = -1;
  /** The text shown (the picked item, or what was typed). */
  text = "";
  style: "dropDownList" | "dropDown" = "dropDownList";
  placeholder = "";
  /** Sent when the pick or text changes: { sender, itemIndex, text }. */
  onChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-combo" });
    if (this.itemIndex >= 0) this.text = this.items[this.itemIndex] ?? "";
    this.#draw();
    this.#ui.listen(this.style === "dropDown" ? "input" : "change", this.#me(), "uiEvent");
  }

  setItems({ items, itemIndex = -1 }: { items: string[]; itemIndex?: number }): void {
    this.items = [...items];
    this.itemIndex = itemIndex;
    this.text = items[itemIndex] ?? (this.style === "dropDown" ? this.text : "");
    this.#draw();
  }

  setItemIndex({ itemIndex }: { itemIndex: number }): void {
    this.itemIndex = itemIndex;
    this.text = this.items[itemIndex] ?? "";
    this.#ui.setValue({ value: this.style === "dropDown" ? this.text : String(itemIndex) });
  }

  setText({ text }: { text: string }): void {
    const index = this.items.indexOf(text);
    if (this.style === "dropDownList" && index < 0) return;
    this.text = text;
    this.itemIndex = index;
    this.#ui.setValue({ value: this.style === "dropDown" ? text : String(index) });
  }

  /** From the ui: picked or typed. */
  uiEvent(e: UiEvent): void {
    if (this.style === "dropDown") {
      this.text = e.value ?? "";
      this.itemIndex = this.items.indexOf(this.text);
    } else {
      this.itemIndex = Number(e.value ?? -1);
      this.text = this.items[this.itemIndex] ?? "";
    }
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, itemIndex: this.itemIndex, text: this.text });
  }

  #draw(): void {
    const list = `${this.thingId}-items`;
    if (this.style === "dropDown") {
      const attrs: Record<string, string> = { type: "text", list, value: this.text };
      if (this.placeholder) attrs.placeholder = this.placeholder;
      this.#ui.content([{ tag: "input", attrs }, { tag: "datalist", attrs: { id: list }, children: this.items.map((item) => ({ tag: "option", attrs: { value: item } })) }]);
      return;
    }
    const options = this.items.map((item, i) => ({ tag: "option", attrs: { value: String(i), ...(i === this.itemIndex ? { selected: "" } : {}) }, text: item }));
    const blank = this.itemIndex < 0 ? [{ tag: "option", attrs: { value: "-1", selected: "", disabled: "", hidden: "" }, text: this.placeholder }] : [];
    this.#ui.content([{ tag: "select", attrs: { value: String(this.itemIndex) }, children: [...blank, ...options] }]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default ComboBox;
