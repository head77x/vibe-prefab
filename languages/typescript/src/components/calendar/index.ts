// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * A month of days to pick a date from (Delphi's TMonthCalendar and TCalendarView). The arrows show the
 * month before and after. Dates are ISO text, such as "2026-11-29".
 *
 * @tags ui, control, vcl, win32, win10
 */
export class Calendar extends Component {
  /** The picked date; "" means today is shown and none is picked. */
  date = "";
  /** First day of the week: 0 Sunday, 1 Monday. */
  firstDayOfWeek = 0;
  /** Short day names, Sunday first. */
  dayNames: string[] = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  /** Month names, January first. */
  monthNames: string[] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  /** Sent when a date is picked: { sender, date }. */
  onChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #year = 0;
  #month = 0;

  start(): void {
    this.#ui.mount("div", { class: "pc-calendar" });
    this.#show(this.date);
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-date], [data-move]" });
  }

  setDate({ date }: { date: string }): void {
    this.date = date;
    this.#show(date);
  }

  nextMonth(): void {
    this.#move(1);
  }

  prevMonth(): void {
    this.#move(-1);
  }

  /** From the ui: a day or an arrow was clicked. */
  uiEvent(e: UiEvent): void {
    if (e.data?.move) return this.#move(Number(e.data.move));
    const date = e.data?.date;
    if (!date) return;
    this.setDate({ date });
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, date });
  }

  #show(date: string): void {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
    const now = new Date();
    this.#year = m ? Number(m[1]) : now.getFullYear();
    this.#month = m ? Number(m[2]) - 1 : now.getMonth();
    this.#draw();
  }

  #move(delta: number): void {
    const months = this.#year * 12 + this.#month + delta;
    this.#year = Math.floor(months / 12);
    this.#month = months - this.#year * 12;
    this.#draw();
  }

  #draw(): void {
    const first = new Date(this.#year, this.#month, 1).getDay();
    const offset = (first - this.firstDayOfWeek + 7) % 7;
    const days: UiNode[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(this.#year, this.#month, 1 - offset + i);
      const value = iso(d.getFullYear(), d.getMonth(), d.getDate());
      const attrs: Record<string, string> = { "data-date": value, "aria-selected": String(value === this.date) };
      if (d.getMonth() !== this.#month) attrs["data-other"] = "";
      days.push({ tag: "td", attrs, text: String(d.getDate()) });
    }
    const weeks = Array.from({ length: 6 }, (_, w) => ({ tag: "tr", children: days.slice(w * 7, w * 7 + 7) }));
    const names = Array.from({ length: 7 }, (_, i) => ({ tag: "th", text: this.dayNames[(i + this.firstDayOfWeek) % 7] ?? "" }));
    this.#ui.content([
      {
        tag: "header",
        children: [
          { tag: "button", attrs: { type: "button", "data-move": "-1", "aria-label": "Previous month" }, text: "‹" },
          { tag: "span", text: `${this.monthNames[this.#month] ?? ""} ${this.#year}` },
          { tag: "button", attrs: { type: "button", "data-move": "1", "aria-label": "Next month" }, text: "›" },
        ],
      },
      { tag: "table", attrs: { role: "grid" }, children: [{ tag: "thead", children: [{ tag: "tr", children: names }] }, { tag: "tbody", children: weeks }] },
    ]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Calendar;
