// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

export type ScheduleEvent = { id: string; title: string; start: string; end: string; allDay?: boolean; color?: string };
export type ScheduleViewMode = "day" | "week" | "month" | "agenda";

const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * A day, week, month, or agenda view of timed and all-day events. Clicking a slot or an event reports it;
 * the arrows move the visible date. This is a schedule, not the date-picking calendar.
 *
 * @tags ui, control, calendar, schedule, collaboration
 */
export class ScheduleView extends Component {
  view: ScheduleViewMode = "week";
  /** The focused day, ISO date. Empty means today. */
  date = "";
  events: ScheduleEvent[] = [];
  /** First hour shown in day and week views. */
  hourStart = 8;
  /** Last hour shown in day and week views. */
  hourEnd = 18;
  firstDayOfWeek = 0;
  /** Sent when a time slot is chosen: { sender, start, end, allDay }. */
  onSelectSlot: Handler | null = null;
  /** Sent when an event is chosen: { sender, id }. */
  onSelectEvent: Handler | null = null;
  /** Sent when the visible date or view changes: { sender, date, view }. */
  onNavigate: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-schedule" });
    if (!this.date) this.date = isoDay(new Date());
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-slot], [data-event], [data-move], [data-view]" });
  }

  setView({ view }: { view: ScheduleViewMode }): void {
    this.view = view;
    this.#draw();
    this.#navigated();
  }

  setDate({ date }: { date: string }): void {
    this.date = date;
    this.#draw();
    this.#navigated();
  }

  setEvents({ events }: { events: ScheduleEvent[] }): void {
    this.events = events.map((event) => ({ ...event }));
    this.#draw();
  }

  next(): void {
    this.#shift(1);
  }

  prev(): void {
    this.#shift(-1);
  }

  today(): void {
    this.date = isoDay(new Date());
    this.#draw();
    this.#navigated();
  }

  /** From the ui: slots, events, arrows, and view buttons. */
  uiEvent(event: UiEvent): void {
    if (event.data?.move) return this.#shift(Number(event.data.move));
    if (event.data?.view) return this.setView({ view: event.data.view as ScheduleViewMode });
    if (event.data?.event) {
      fire((to, action, payload) => this.send(to, action, payload), this.onSelectEvent, "onSelectEvent", { sender: this.thingId, id: event.data.event });
      return;
    }
    if (event.data?.slot) {
      const start = event.data.slot;
      const allDay = event.data.allday === "";
      fire((to, action, payload) => this.send(to, action, payload), this.onSelectSlot, "onSelectSlot", { sender: this.thingId, start, end: event.data.end ?? start, allDay });
    }
  }

  #shift(direction: number): void {
    const current = this.#day();
    if (this.view === "month") current.setMonth(current.getMonth() + direction);
    else current.setDate(current.getDate() + direction * (this.view === "day" ? 1 : 7));
    this.date = isoDay(current);
    this.#draw();
    this.#navigated();
  }

  #navigated(): void {
    fire((to, action, payload) => this.send(to, action, payload), this.onNavigate, "onNavigate", { sender: this.thingId, date: this.date, view: this.view });
  }

  #day(): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(this.date);
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date();
  }

  #draw(): void {
    this.#ui.attrs({ "data-view": this.view, "data-date": this.date });
    this.#ui.content([this.#toolbar(), this.view === "month" ? this.#month() : this.view === "agenda" ? this.#agenda() : this.#grid()]);
  }

  #toolbar(): UiNode {
    return {
      tag: "header",
      children: [
        { tag: "button", attrs: { type: "button", "data-move": "-1", "aria-label": "Previous" }, text: "‹" },
        { tag: "span", text: this.date },
        { tag: "button", attrs: { type: "button", "data-move": "1", "aria-label": "Next" }, text: "›" },
        ...(["day", "week", "month", "agenda"] as ScheduleViewMode[]).map((view) => ({ tag: "button", attrs: { type: "button", "data-view": view, "aria-pressed": String(view === this.view) }, text: view })),
      ],
    };
  }

  #days(): Date[] {
    const focus = this.#day();
    if (this.view === "day") return [focus];
    const start = new Date(focus);
    start.setDate(focus.getDate() - ((focus.getDay() - this.firstDayOfWeek + 7) % 7));
    return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }

  #grid(): UiNode {
    const days = this.#days();
    const hours = Array.from({ length: Math.max(1, this.hourEnd - this.hourStart) }, (_, i) => this.hourStart + i);
    return {
      tag: "div",
      attrs: { class: "pc-schedule-grid" },
      children: [
        {
          tag: "div",
          attrs: { class: "pc-schedule-allday" },
          children: days.map((day) => {
            const key = isoDay(day);
            return {
              tag: "div",
              attrs: { "data-slot": key, "data-allday": "", "data-end": key },
              children: this.#onDay(key, true).map((event) => this.#eventNode(event)),
            };
          }),
        },
        ...hours.map((hour) => ({
          tag: "div",
          attrs: { class: "pc-schedule-hour", "data-hour": String(hour) },
          children: days.map((day) => {
            const start = `${isoDay(day)}T${String(hour).padStart(2, "0")}:00`;
            const end = `${isoDay(day)}T${String(hour + 1).padStart(2, "0")}:00`;
            return { tag: "div", attrs: { "data-slot": start, "data-end": end }, children: this.#at(start, end).map((event) => this.#eventNode(event)) };
          }),
        })),
      ],
    };
  }

  #month(): UiNode {
    const focus = this.#day();
    const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
    const offset = (first.getDay() - this.firstDayOfWeek + 7) % 7;
    const cells = Array.from({ length: 42 }, (_, i) => {
      const day = new Date(focus.getFullYear(), focus.getMonth(), 1 - offset + i);
      const key = isoDay(day);
      return { tag: "div", attrs: { "data-slot": key, "data-allday": "", "data-end": key }, children: [{ tag: "span", text: String(day.getDate()) }, ...this.#onDay(key, false).map((event) => this.#eventNode(event))] };
    });
    return { tag: "div", attrs: { class: "pc-schedule-month" }, children: cells };
  }

  #agenda(): UiNode {
    const items = [...this.events].sort((a, b) => (a.start < b.start ? -1 : 1)).map((event) => this.#eventNode(event));
    return { tag: "ol", attrs: { class: "pc-schedule-agenda" }, children: items.length > 0 ? items : [{ tag: "li", text: "No events" }] };
  }

  #onDay(day: string, allDayOnly: boolean): ScheduleEvent[] {
    return this.events.filter((event) => event.start.slice(0, 10) <= day && event.end.slice(0, 10) >= day && (!allDayOnly || event.allDay));
  }

  #at(start: string, end: string): ScheduleEvent[] {
    return this.events.filter((event) => !event.allDay && event.start < end && event.end > start);
  }

  #eventNode(event: ScheduleEvent): UiNode {
    return { tag: "button", attrs: { type: "button", "data-event": event.id, ...(event.color ? { "data-color": event.color } : {}) }, text: event.title };
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default ScheduleView;
