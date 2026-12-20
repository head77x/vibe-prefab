// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A framed list of choices of which one is picked (Delphi's TRadioGroup), in one or more columns.
 *
 * @tags ui, control, vcl, standard
 */
export class RadioGroup extends Component {
  caption = "RadioGroup";
  items: string[] = [];
  /** The picked item; -1 means none. */
  itemIndex = -1;
  columns = 1;
  /** Sent when the person picks an item: { sender, itemIndex, item }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("fieldset", { class: "pc-group" });
    this.#draw();
    this.#ui.listen("change", this.#me(), "uiEvent", { selector: "input" });
  }

  setItems({ items, itemIndex = -1 }: { items: string[]; itemIndex?: number }): void {
    this.items = [...items];
    this.itemIndex = itemIndex;
    this.#draw();
  }

  setItemIndex({ itemIndex }: { itemIndex: number }): void {
    this.itemIndex = itemIndex;
    this.#draw();
  }

  setCaption({ caption }: { caption: string }): void {
    this.caption = caption;
    this.#draw();
  }

  /** From the ui: an item was picked. */
  uiEvent(e: UiEvent): void {
    const index = Number(e.data?.index);
    if (!Number.isInteger(index)) return;
    this.itemIndex = index;
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, itemIndex: index, item: this.items[index] ?? "" });
  }

  #draw(): void {
    const columns = `display:grid;gap:4px 12px;grid-template-columns:repeat(${Math.max(1, this.columns)}, minmax(0, 1fr))`;
    this.#ui.content([
      { tag: "legend", text: this.caption },
      { tag: "div", attrs: { style: columns }, children: this.items.map((item, i) => {
        const attrs: Record<string, string> = { type: "radio", name: this.thingId, "data-index": String(i) };
        if (i === this.itemIndex) attrs.checked = "";
        return { tag: "label", attrs: { class: "pc-check" }, children: [{ tag: "input", attrs }, { tag: "span", text: item }] };
      }) },
    ]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default RadioGroup;
