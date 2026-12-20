// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";
import { iconNode } from "../button/index.js";

/**
 * A scrolling list of items (Delphi's TListBox; TCheckListBox with checkboxes; TListView in list style with
 * icons). Click picks an item; with multiSelect, Ctrl+click adds one and Shift+click a range. The arrow
 * keys move the pick.
 *
 * @tags ui, control, vcl, standard, additional
 */
export class ListBox extends Component {
  items: string[] = [];
  /** The picked (focused) item; -1 means none. */
  itemIndex = -1;
  multiSelect = false;
  /** Indexes of picked items when multiSelect is on. */
  selected: number[] = [];
  /** A check box before each item (TCheckListBox). */
  checkboxes = false;
  /** Checked state per item, when checkboxes is on. */
  checked: boolean[] = [];
  /** An icon per item (a URL, data: URL, or emoji), or none. */
  icons: string[] = [];
  /** Sent when the pick changes: { sender, itemIndex, item, selected }. */
  onClick: Handler | null = null;
  /** Items can be dragged (to drop on something that takes drops, such as a property grid row). */
  dragItems = false;
  /** Sent when an item starts being dragged: { sender, itemIndex, item }. */
  onDragStart: Handler | null = null;
  /** Sent on double-click: { sender, itemIndex, item }. */
  onDblClick: Handler | null = null;
  /** Sent when a check box changes: { sender, index, item, checked }. */
  onClickCheck: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("ul", { class: "pc-list", role: "listbox", tabindex: "0" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "li" });
    // No selector: the first click redraws the items, so a browser may send the double-click to the list.
    this.#ui.listen("dblclick", this.#me(), "uiEvent");
    this.#ui.listen("keydown", this.#me(), "uiEvent");
    this.#ui.listen("dragstart", this.#me(), "uiEvent", { selector: "li" });
  }

  /** Show other items (and, when given, their icons and check boxes' states). */
  setItems({ items, itemIndex = -1, icons, checked }: { items: string[]; itemIndex?: number; icons?: string[]; checked?: boolean[] }): void {
    this.items = [...items];
    if (icons) this.icons = [...icons];
    this.itemIndex = itemIndex;
    this.selected = itemIndex >= 0 ? [itemIndex] : [];
    this.checked = checked ? items.map((_, i) => checked[i] === true) : this.checked.slice(0, items.length);
    this.#draw();
  }

  /** Add an item at the end, or at index (Items.Add / Items.Insert). */
  add({ item, index, icon }: { item: string; index?: number; icon?: string }): void {
    const at = index === undefined ? this.items.length : Math.max(0, Math.min(index, this.items.length));
    this.items.splice(at, 0, item);
    this.checked.splice(at, 0, false);
    if (icon !== undefined || this.icons.length > 0) this.icons.splice(at, 0, icon ?? "");
    if (this.itemIndex >= at) this.itemIndex += 1;
    this.selected = this.selected.map((i) => (i >= at ? i + 1 : i));
    this.#draw();
  }

  /** Remove the item at index (Items.Delete). */
  remove({ index }: { index: number }): void {
    if (index < 0 || index >= this.items.length) return;
    for (const list of [this.items, this.checked, this.icons] as unknown[][]) list.splice(index, 1);
    if (this.itemIndex === index) this.itemIndex = -1;
    else if (this.itemIndex > index) this.itemIndex -= 1;
    this.selected = this.selected.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i));
    this.#draw();
  }

  clear(): void {
    this.setItems({ items: [] });
  }

  setItemIndex({ itemIndex }: { itemIndex: number }): void {
    this.itemIndex = itemIndex;
    this.selected = itemIndex >= 0 ? [itemIndex] : [];
    this.#draw();
  }

  setChecked({ index, checked }: { index: number; checked: boolean }): void {
    this.checked[index] = checked;
    this.#draw();
  }

  /**
   * Answer the pick.
   * @replies itemIndex: number - The picked item.
   * @replies item: string - Its text.
   * @replies selected: number[] - All picked indexes.
   * @replies checked: number[] - Indexes of checked items.
   */
  getSelected({ reply }: { reply?: Reply }): void {
    this.reply(reply, { itemIndex: this.itemIndex, item: this.items[this.itemIndex] ?? "", selected: [...this.selected], checked: this.items.map((_, i) => i).filter((i) => this.checked[i]) });
  }

  /** From the ui: clicks, double-clicks, and arrow keys. */
  uiEvent(e: UiEvent): void {
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    if (e.event === "keydown") {
      const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[e.key ?? ""];
      if (step === undefined || this.items.length === 0) return;
      const next = Math.max(0, Math.min(this.items.length - 1, (this.itemIndex < 0 ? -1 : this.itemIndex) + step));
      this.setItemIndex({ itemIndex: next });
      return this.#picked();
    }
    const index = e.event === "dblclick" && e.data?.index === undefined ? this.itemIndex : Number(e.data?.index);
    if (!Number.isInteger(index) || index < 0 || index >= this.items.length) return;
    if (e.event === "dragstart") return void (this.dragItems && fire(send, this.onDragStart, "onDragStart", { sender: this.thingId, itemIndex: index, item: this.items[index] }));
    if (e.event === "dblclick") return fire(send, this.onDblClick, "onDblClick", { sender: this.thingId, itemIndex: index, item: this.items[index] });
    if (this.checkboxes && e.data?.check !== undefined) {
      this.checked[index] = !this.checked[index];
      this.#draw();
      return fire(send, this.onClickCheck, "onClickCheck", { sender: this.thingId, index, item: this.items[index], checked: this.checked[index] });
    }
    if (this.multiSelect && e.ctrl) this.selected = this.selected.includes(index) ? this.selected.filter((i) => i !== index) : [...this.selected, index].sort((a, b) => a - b);
    else if (this.multiSelect && e.shift && this.itemIndex >= 0) {
      const [a, b] = [Math.min(this.itemIndex, index), Math.max(this.itemIndex, index)];
      this.selected = Array.from({ length: b - a + 1 }, (_, i) => a + i);
    } else this.selected = [index];
    this.itemIndex = index;
    this.#draw();
    this.#picked();
  }

  #picked(): void {
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, itemIndex: this.itemIndex, item: this.items[this.itemIndex] ?? "", selected: [...this.selected] });
  }

  #draw(): void {
    this.#ui.attrs({ "aria-multiselectable": this.multiSelect ? "true" : null });
    this.#ui.content(
      this.items.map((item, i) => ({
        tag: "li",
        attrs: { role: "option", "data-index": String(i), "aria-selected": String(this.selected.includes(i)), ...(this.dragItems ? { draggable: "true" } : {}) },
        children: [
          ...(this.checkboxes ? [{ tag: "input", attrs: { type: "checkbox", tabindex: "-1", "data-check": "", ...(this.checked[i] ? { checked: "" } : {}) } }] : []),
          ...iconNode(this.icons[i] ?? ""),
          { tag: "span", text: item },
        ],
      })),
    );
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default ListBox;
