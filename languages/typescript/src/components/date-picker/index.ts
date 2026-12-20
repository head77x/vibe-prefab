// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A field that picks a date, a time, or both (Delphi's TDateTimePicker; TDatePicker and TTimePicker from
 * Windows 10 controls). Values are ISO text: "2026-11-29", "14:30", "2026-11-29T14:30".
 *
 * @tags ui, control, vcl, win32, win10
 */
export class DatePicker extends Component {
  kind: "date" | "time" | "datetime" = "date";
  /** The picked value as ISO text; "" means none. */
  value = "";
  /** Earliest and latest allowed values; "" means no limit. */
  min = "";
  max = "";
  /** Sent when the value changes: { sender, value }. */
  onChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-date" });
    const attrs: Record<string, string> = { type: this.kind === "datetime" ? "datetime-local" : this.kind, value: this.value };
    if (this.min) attrs.min = this.min;
    if (this.max) attrs.max = this.max;
    this.#ui.content([{ tag: "input", attrs }]);
    this.#ui.listen("change", this.#me(), "uiEvent");
  }

  setValue({ value }: { value: string }): void {
    this.value = value;
    this.#ui.setValue({ value });
  }

  /** From the ui: a value was picked. */
  uiEvent(e: UiEvent): void {
    this.value = e.value ?? "";
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, value: this.value });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default DatePicker;
