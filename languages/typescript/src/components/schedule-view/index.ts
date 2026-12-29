// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

export type ScheduleViewMode = "day" | "3day" | "week" | "month" | "agenda";
export type ScheduleRecurrenceFreq = "daily" | "weekly" | "monthly" | "yearly";
export type ScheduleRecurrenceName = "none" | "daily" | "weekly" | "weekdays" | "monthly" | "yearly";
export type ScheduleRecurrenceRule = {
  freq: ScheduleRecurrenceFreq;
  interval?: number;
  byWeekday?: number[];
  until?: string;
  count?: number;
};
export type ScheduleRecurrence = ScheduleRecurrenceName | ScheduleRecurrenceRule;
export type ScheduleEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  color?: string;
  calendarId?: string;
  location?: string;
  description?: string;
  status?: string;
  rsvp?: string;
  recurrence?: ScheduleRecurrence;
};
export type ScheduleCalendar = { id: string; name: string; color: string; visible?: boolean };
export type ScheduleLabels = {
  today: string;
  day: string;
  threeDay: string;
  week: string;
  month: string;
  agenda: string;
  allDay: string;
  more: string;
  noEvents: string;
};

type Instant = { date: Date; day: string; minutes: number; dateOnly: boolean };
type Rule = { freq: ScheduleRecurrenceFreq | "weekdays"; interval: number; byWeekday?: number[]; until?: Instant; count?: number };
type Occurrence = {
  event: ScheduleEvent;
  start: Date;
  end: Date;
  startStamp: string;
  endStamp: string;
  startDay: string;
  endDay: string;
  startMin: number;
  endMin: number;
  allDay: boolean;
  color: string;
};
type Packed = Occurrence & { col: number; cols: number };

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_SCAN = 800;
const MAX_YIELD = 400;
const MONTH_PILLS = 3;
const MONTH_DOTS = 3;
const AGENDA_DAYS = 31;
const DEFAULT_COLOR = "#1a73e8";
const VIEWS: ScheduleViewMode[] = ["day", "3day", "week", "month", "agenda"];

const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const localStamp = (date: Date) => `${isoDay(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const cloneDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const addDaysAt = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
const lastDayOfMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

const addMonthsClamped = (date: Date, delta: number) => {
  const day = date.getDate();
  const cursor = new Date(date.getFullYear(), date.getMonth() + delta, 1);
  cursor.setDate(Math.min(day, lastDayOfMonth(cursor.getFullYear(), cursor.getMonth())));
  return cursor;
};

const parseInstant = (value: string): Instant => {
  const day = DATE_ONLY.exec(value);
  if (day) {
    const date = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
    return { date, day: isoDay(date), minutes: 0, dateOnly: true };
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    const fallback = new Date();
    return { date: fallback, day: isoDay(fallback), minutes: fallback.getHours() * 60 + fallback.getMinutes(), dateOnly: false };
  }
  return { date, day: isoDay(date), minutes: date.getHours() * 60 + date.getMinutes(), dateOnly: false };
};

const safeColor = (color: string | undefined) => {
  if (!color) return DEFAULT_COLOR;
  return /^(#([0-9a-f]{3,8})|[a-z]+|rgba?\([^)]+\)|hsla?\([^)]+\))$/i.test(color.trim()) ? color.trim() : DEFAULT_COLOR;
};

const asRule = (recurrence: ScheduleRecurrence | undefined): Rule | null => {
  if (!recurrence || recurrence === "none") return null;
  if (recurrence === "weekdays") return { freq: "weekdays", interval: 1, byWeekday: [1, 2, 3, 4, 5] };
  if (typeof recurrence === "string") return { freq: recurrence, interval: 1 };
  const interval = Math.max(1, Math.floor(recurrence.interval ?? 1));
  return {
    freq: recurrence.freq,
    interval,
    byWeekday: recurrence.byWeekday,
    until: recurrence.until ? parseInstant(recurrence.until) : undefined,
    count: recurrence.count !== undefined ? Math.max(0, Math.floor(recurrence.count)) : undefined,
  };
};

const matchesRule = (rule: Rule, origin: Date, cursor: Date) => {
  if (rule.freq === "weekdays") return cursor.getDay() >= 1 && cursor.getDay() <= 5;
  if (rule.byWeekday && rule.byWeekday.length > 0 && !rule.byWeekday.includes(cursor.getDay())) return false;
  if (rule.freq === "daily") return daysBetween(origin, cursor) % rule.interval === 0;
  if (rule.freq === "weekly") {
    const weeks = Math.floor(daysBetween(origin, cursor) / 7);
    if (rule.byWeekday && rule.byWeekday.length > 0) return weeks % rule.interval === 0;
    return cursor.getDay() === origin.getDay() && daysBetween(origin, cursor) % (7 * rule.interval) === 0;
  }
  if (rule.freq === "monthly") {
    const months = (cursor.getFullYear() - origin.getFullYear()) * 12 + (cursor.getMonth() - origin.getMonth());
    const target = Math.min(origin.getDate(), lastDayOfMonth(cursor.getFullYear(), cursor.getMonth()));
    return months >= 0 && months % rule.interval === 0 && cursor.getDate() === target;
  }
  const years = cursor.getFullYear() - origin.getFullYear();
  const target = Math.min(origin.getDate(), lastDayOfMonth(cursor.getFullYear(), origin.getMonth()));
  return years >= 0 && years % rule.interval === 0 && cursor.getMonth() === origin.getMonth() && cursor.getDate() === target;
};

const overlapsDay = (occ: Occurrence, day: string) => occ.startDay <= day && occ.endDay >= day;

const timedOnDay = (occ: Occurrence, day: string) => {
  if (occ.allDay) return false;
  if (occ.startDay === occ.endDay) return occ.startDay === day;
  return occ.startDay <= day && occ.endDay >= day && !(occ.endDay === day && occ.endMin === 0 && occ.startDay !== day);
};

const minutesOnDay = (occ: Occurrence, day: string) => {
  const startMin = occ.startDay < day ? 0 : occ.startMin;
  const endMin = occ.endDay > day ? 24 * 60 : occ.endMin === 0 && occ.endDay === day && occ.startDay !== day ? 24 * 60 : occ.endMin;
  return { startMin, endMin: Math.max(startMin + 15, endMin) };
};

const packOverlaps = (items: Occurrence[], day: string): Packed[] => {
  const laid = items
    .map((item) => ({ item, ...minutesOnDay(item, day) }))
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const columns: { end: number }[] = [];
  const placed: (Packed & { startMin: number; endMin: number })[] = [];
  for (const entry of laid) {
    let col = columns.findIndex((column) => column.end <= entry.startMin);
    if (col < 0) {
      col = columns.length;
      columns.push({ end: entry.endMin });
    } else columns[col] = { end: entry.endMin };
    placed.push({ ...entry.item, col, cols: 1, startMin: entry.startMin, endMin: entry.endMin });
  }
  for (const event of placed) {
    const group = placed.filter((other) => other.startMin < event.endMin && other.endMin > event.startMin);
    event.cols = Math.max(1, ...group.map((other) => other.col + 1));
  }
  return placed;
};

const localeLabels = (locale: string): ScheduleLabels =>
  locale.toLowerCase().startsWith("ko")
    ? { today: "오늘", day: "일", threeDay: "3일", week: "주", month: "월", agenda: "일정", allDay: "종일", more: "더보기", noEvents: "일정 없음" }
    : { today: "Today", day: "Day", threeDay: "3 day", week: "Week", month: "Month", agenda: "Agenda", allDay: "All day", more: "More", noEvents: "No events" };

/**
 * A day, 3-day, week, month, or agenda view of timed, all-day, and recurring events. Clicking a slot or an
 * event reports it; the arrows move the visible date. This is a schedule, not the date-picking calendar.
 *
 * @tags ui, control, calendar, schedule, collaboration
 */
export class ScheduleView extends Component {
  /** The view: day, 3day, week, month, or agenda. */
  view: ScheduleViewMode = "week";
  /** The focused day, ISO date. Empty means today. */
  date = "";
  /** Timed, all-day, and recurring events. ISO date-only strings stay on that local calendar day. */
  events: ScheduleEvent[] = [];
  /** First hour shown in day, 3-day, and week views. */
  hourStart = 8;
  /** Last hour shown in day, 3-day, and week views (exclusive). */
  hourEnd = 18;
  /** First day of the week: 0 Sunday, 1 Monday. */
  firstDayOfWeek = 0;
  /** BCP 47 locale for dates, times, and default labels. */
  locale = "en-US";
  /** When false, the built-in toolbar is omitted so the app can draw its own. */
  showToolbar = true;
  /** Overrides for toolbar and empty-state labels. */
  labels: Partial<ScheduleLabels> = {};
  /** Named calendars that can hide events and supply a default color. */
  calendars: ScheduleCalendar[] = [];
  /** Sent when a time slot is chosen: { sender, start, end, allDay }. */
  onSelectSlot: Handler | null = null;
  /** Sent when an event is chosen: { sender, id, occurrenceStart, occurrenceEnd }. */
  onSelectEvent: Handler | null = null;
  /** Sent when the visible date or view changes: { sender, date, view }. */
  onNavigate: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #nowKey = "";

  start(): void {
    this.#ui.mount("div", { class: "pc-schedule" });
    if (!this.date) this.date = isoDay(new Date());
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-slot], [data-event], [data-move], [data-view], [data-go-today], [data-more], [data-day]" });
  }

  update(_dt: number): void {
    const now = new Date();
    const key = `${isoDay(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    if (key === this.#nowKey) return;
    this.#nowKey = key;
    if (this.view === "day" || this.view === "3day" || this.view === "week") this.#draw();
  }

  /** Switch the visible view. */
  setView({ view }: { view: ScheduleViewMode }): void {
    if (!VIEWS.includes(view)) return;
    this.view = view;
    this.#draw();
    this.#navigated();
  }

  /** Move the focused day. */
  setDate({ date }: { date: string }): void {
    this.date = parseInstant(date).day;
    this.#draw();
    this.#navigated();
  }

  /** Replace every event. */
  setEvents({ events }: { events: ScheduleEvent[] }): void {
    this.events = events.map((event) => ({ ...event }));
    this.#draw();
  }

  /** Replace the calendar list used for visibility and default colors. */
  setCalendars({ calendars }: { calendars: ScheduleCalendar[] }): void {
    this.calendars = calendars.map((calendar) => ({ ...calendar }));
    this.#draw();
  }

  /** Show or hide one calendar. */
  toggleCalendar({ id }: { id: string }): void {
    this.calendars = this.calendars.map((calendar) => (calendar.id === id ? { ...calendar, visible: calendar.visible === false } : calendar));
    this.#draw();
  }

  /** Move forward by a day, 3 days, a week, or a month, depending on the view. */
  next(): void {
    this.#shift(1);
  }

  /** Move back by a day, 3 days, a week, or a month, depending on the view. */
  prev(): void {
    this.#shift(-1);
  }

  /** Focus today. */
  today(): void {
    this.date = isoDay(new Date());
    this.#draw();
    this.#navigated();
  }

  /** From the ui: slots, events, arrows, view buttons, Today, and month overflow. */
  uiEvent(event: UiEvent): void {
    const data = event.data ?? {};
    if (data.move) return this.#shift(Number(data.move));
    if ("goToday" in data) return this.today();
    if (data.view) return this.setView({ view: data.view as ScheduleViewMode });
    if (data.more) {
      this.date = data.more;
      this.view = "day";
      this.#draw();
      this.#navigated();
      return;
    }
    if (data.event) {
      fire((to, action, payload) => this.send(to, action, payload), this.onSelectEvent, "onSelectEvent", {
        sender: this.thingId,
        id: data.event,
        occurrenceStart: data.occStart ?? data.event,
        occurrenceEnd: data.occEnd ?? data.occStart ?? data.event,
      });
      return;
    }
    if (data.day && this.view === "month") {
      this.date = data.day;
      this.#draw();
      this.#navigated();
    }
    if (data.slot) {
      const start = data.slot;
      const allDay = data.allday === "";
      fire((to, action, payload) => this.send(to, action, payload), this.onSelectSlot, "onSelectSlot", { sender: this.thingId, start, end: data.end ?? start, allDay });
    }
  }

  #shift(direction: number): void {
    const current = this.#day();
    let next = current;
    if (this.view === "month") next = addMonthsClamped(current, direction);
    else if (this.view === "day") next = addDays(current, direction);
    else if (this.view === "3day") next = addDays(current, direction * 3);
    else next = addDays(current, direction * 7);
    this.date = isoDay(next);
    this.#draw();
    this.#navigated();
  }

  #navigated(): void {
    fire((to, action, payload) => this.send(to, action, payload), this.onNavigate, "onNavigate", { sender: this.thingId, date: this.date, view: this.view });
  }

  #day(): Date {
    return parseInstant(this.date || isoDay(new Date())).date;
  }

  #text(): ScheduleLabels {
    return { ...localeLabels(this.locale), ...this.labels };
  }

  #calendarOf(event: ScheduleEvent): ScheduleCalendar | undefined {
    return event.calendarId ? this.calendars.find((calendar) => calendar.id === event.calendarId) : undefined;
  }

  #visible(event: ScheduleEvent): boolean {
    const calendar = this.#calendarOf(event);
    return !calendar || calendar.visible !== false;
  }

  #colorOf(event: ScheduleEvent): string {
    return safeColor(event.color ?? this.#calendarOf(event)?.color);
  }

  #range(): { start: Date; end: Date } {
    const focus = this.#day();
    if (this.view === "day") return { start: cloneDay(focus), end: cloneDay(focus) };
    if (this.view === "3day") return { start: cloneDay(focus), end: addDays(focus, 2) };
    if (this.view === "week" || this.view === "agenda") {
      if (this.view === "agenda") return { start: cloneDay(focus), end: addDays(focus, AGENDA_DAYS - 1) };
      const start = addDays(focus, -((focus.getDay() - this.firstDayOfWeek + 7) % 7));
      return { start, end: addDays(start, 6) };
    }
    const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
    const offset = (first.getDay() - this.firstDayOfWeek + 7) % 7;
    const start = addDays(first, -offset);
    return { start, end: addDays(start, 41) };
  }

  #occurrences(): Occurrence[] {
    const range = this.#range();
    const windowStart = cloneDay(range.start);
    const windowEnd = new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate(), 23, 59, 59, 999);
    const out: Occurrence[] = [];
    for (const event of this.events) {
      if (!this.#visible(event)) continue;
      out.push(...this.#expand(event, windowStart, windowEnd));
    }
    return out.sort((a, b) => a.start.getTime() - b.start.getTime() || a.event.title.localeCompare(b.event.title));
  }

  #expand(event: ScheduleEvent, windowStart: Date, windowEnd: Date): Occurrence[] {
    const allDay = Boolean(event.allDay) || DATE_ONLY.test(event.start);
    const originStart = parseInstant(event.start);
    const originEnd = parseInstant(event.end || event.start);
    const durationMs = Math.max(allDay ? 0 : 15 * 60000, originEnd.date.getTime() - originStart.date.getTime());
    const spanDays = allDay ? Math.max(0, daysBetween(originStart.date, originEnd.dateOnly || allDay ? originEnd.date : originEnd.date)) : 0;
    const rule = asRule(event.recurrence);
    const make = (start: Date): Occurrence => {
      const end = allDay ? addDays(start, spanDays) : new Date(start.getTime() + durationMs);
      const startDay = isoDay(start);
      const endDay = allDay ? isoDay(end) : isoDay(end.getHours() === 0 && end.getMinutes() === 0 && end.getTime() > start.getTime() ? addDays(end, -1) : end);
      return {
        event,
        start,
        end,
        startStamp: allDay ? startDay : localStamp(start),
        endStamp: allDay ? isoDay(end) : localStamp(end),
        startDay,
        endDay,
        startMin: allDay ? 0 : start.getHours() * 60 + start.getMinutes(),
        endMin: allDay ? 24 * 60 : end.getHours() * 60 + end.getMinutes() || (isoDay(end) !== startDay ? 24 * 60 : 0),
        allDay,
        color: this.#colorOf(event),
      };
    };
    if (!rule) {
      const occ = make(allDay ? cloneDay(originStart.date) : originStart.date);
      return occ.startDay <= isoDay(windowEnd) && occ.endDay >= isoDay(windowStart) ? [occ] : [];
    }

    const origin = allDay ? cloneDay(originStart.date) : originStart.date;
    let cursor = new Date(origin);
    if (rule.freq === "monthly") cursor = new Date(origin.getFullYear(), origin.getMonth(), 1, origin.getHours(), origin.getMinutes());
    if (rule.freq === "yearly") cursor = new Date(origin.getFullYear(), origin.getMonth(), 1, origin.getHours(), origin.getMinutes());
    if (rule.count === undefined) cursor = this.#seek(rule, origin, cursor, windowStart);

    const out: Occurrence[] = [];
    let seen = 0;
    for (let i = 0; i < MAX_SCAN && out.length < MAX_YIELD; i++) {
      let point = new Date(cursor);
      if (rule.freq === "monthly") {
        point = new Date(cursor.getFullYear(), cursor.getMonth(), Math.min(origin.getDate(), lastDayOfMonth(cursor.getFullYear(), cursor.getMonth())), origin.getHours(), origin.getMinutes());
      } else if (rule.freq === "yearly") {
        point = new Date(cursor.getFullYear(), origin.getMonth(), Math.min(origin.getDate(), lastDayOfMonth(cursor.getFullYear(), origin.getMonth())), origin.getHours(), origin.getMinutes());
      }
      if (point.getTime() + durationMs < origin.getTime() - 1000) {
        cursor = this.#advance(rule, cursor, origin);
        continue;
      }
      if (rule.until) {
        const untilEnd = rule.until.dateOnly ? new Date(rule.until.date.getFullYear(), rule.until.date.getMonth(), rule.until.date.getDate(), 23, 59, 59, 999) : rule.until.date;
        if (point.getTime() > untilEnd.getTime()) break;
      }
      if (matchesRule(rule, origin, point) && isoDay(point) >= isoDay(origin)) {
        seen += 1;
        if (rule.count !== undefined && seen > rule.count) break;
        const occ = make(allDay ? cloneDay(point) : point);
        if (occ.startDay <= isoDay(windowEnd) && occ.endDay >= isoDay(windowStart)) out.push(occ);
        if (point.getTime() > windowEnd.getTime() && occ.startDay > isoDay(windowEnd)) break;
      }
      cursor = this.#advance(rule, cursor, origin);
      if (cursor.getTime() > windowEnd.getTime() + 86400000 * 2 && (rule.freq === "daily" || rule.freq === "weekdays" || rule.freq === "weekly")) break;
    }
    return out;
  }

  #seek(rule: Rule, origin: Date, cursor: Date, windowStart: Date): Date {
    if (cursor.getTime() >= windowStart.getTime()) return cursor;
    if (rule.freq === "monthly") {
      const months = (windowStart.getFullYear() - origin.getFullYear()) * 12 + (windowStart.getMonth() - origin.getMonth());
      const skip = Math.max(0, Math.floor((months - 1) / rule.interval) * rule.interval);
      return new Date(origin.getFullYear(), origin.getMonth() + skip, 1, origin.getHours(), origin.getMinutes());
    }
    if (rule.freq === "yearly") {
      const years = windowStart.getFullYear() - origin.getFullYear();
      const skip = Math.max(0, Math.floor((years - 1) / rule.interval) * rule.interval);
      return new Date(origin.getFullYear() + skip, origin.getMonth(), 1, origin.getHours(), origin.getMinutes());
    }
    const diff = Math.max(0, daysBetween(origin, windowStart) - 2);
    if (rule.freq === "weekly" && !(rule.byWeekday && rule.byWeekday.length > 0)) {
      const step = 7 * rule.interval;
      return addDaysAt(origin, Math.floor(diff / step) * step);
    }
    if (rule.freq === "daily") return addDaysAt(origin, Math.floor(diff / rule.interval) * rule.interval);
    return addDaysAt(origin, diff);
  }

  #advance(rule: Rule, cursor: Date, origin: Date): Date {
    if (rule.freq === "monthly") return new Date(cursor.getFullYear(), cursor.getMonth() + rule.interval, 1, origin.getHours(), origin.getMinutes());
    if (rule.freq === "yearly") return new Date(cursor.getFullYear() + rule.interval, origin.getMonth(), 1, origin.getHours(), origin.getMinutes());
    if (rule.freq === "weekly" && !(rule.byWeekday && rule.byWeekday.length > 0)) return addDaysAt(cursor, 7 * rule.interval);
    return addDaysAt(cursor, 1);
  }

  #draw(): void {
    const days = this.#timeDays();
    const cols = this.view === "day" ? 1 : this.view === "3day" ? 3 : 7;
    this.#ui.attrs({ "data-view": this.view, "data-date": this.date, "data-cols": String(cols) });
    this.#ui.style({ "--pc-schedule-cols": String(cols) });
    const body = this.view === "month" ? this.#month() : this.view === "agenda" ? this.#agenda() : this.#grid(days);
    this.#ui.content(this.showToolbar ? [this.#toolbar(), body] : [body]);
  }

  #toolbar(): UiNode {
    const labels = this.#text();
    const names: Record<ScheduleViewMode, string> = { day: labels.day, "3day": labels.threeDay, week: labels.week, month: labels.month, agenda: labels.agenda };
    return {
      tag: "header",
      attrs: { class: "pc-schedule-toolbar" },
      children: [
        { tag: "button", attrs: { type: "button", class: "pc-schedule-nav", "data-move": "-1", "aria-label": "Previous" }, text: "‹" },
        { tag: "button", attrs: { type: "button", class: "pc-schedule-nav", "data-move": "1", "aria-label": "Next" }, text: "›" },
        { tag: "button", attrs: { type: "button", class: "pc-schedule-today", "data-go-today": "" }, text: labels.today },
        { tag: "h2", attrs: { class: "pc-schedule-title" }, text: this.#title() },
        {
          tag: "div",
          attrs: { class: "pc-schedule-views", role: "tablist" },
          children: VIEWS.map((view) => ({
            tag: "button",
            attrs: { type: "button", "data-view": view, "aria-pressed": String(view === this.view) },
            text: names[view],
          })),
        },
      ],
    };
  }

  #title(): string {
    const focus = this.#day();
    const locale = this.locale || "en-US";
    if (this.view === "day") return new Intl.DateTimeFormat(locale, { weekday: "short", month: "long", day: "numeric", year: "numeric" }).format(focus);
    if (this.view === "month" || this.view === "agenda") return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(focus);
    const days = this.#timeDays();
    const first = days[0] ?? focus;
    const last = days[days.length - 1] ?? focus;
    if (first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()) {
      return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(first);
    }
    const left = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(first);
    const right = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" }).format(last);
    return `${left} – ${right}`;
  }

  #timeDays(): Date[] {
    const focus = this.#day();
    if (this.view === "day") return [cloneDay(focus)];
    if (this.view === "3day") return Array.from({ length: 3 }, (_, i) => addDays(focus, i));
    const start = addDays(focus, -((focus.getDay() - this.firstDayOfWeek + 7) % 7));
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }

  #hours(): number[] {
    const start = Math.max(0, Math.min(23, Math.floor(this.hourStart)));
    const end = Math.max(start + 1, Math.min(24, Math.floor(this.hourEnd)));
    return Array.from({ length: end - start }, (_, i) => start + i);
  }

  #grid(days: Date[]): UiNode {
    const hours = this.#hours();
    const today = isoDay(new Date());
    const labels = this.#text();
    const locale = this.locale || "en-US";
    const occs = this.#occurrences();
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
    return {
      tag: "div",
      attrs: { class: "pc-schedule-timegrid" },
      children: [
        {
          tag: "div",
          attrs: { class: "pc-schedule-head" },
          children: [
            { tag: "div", attrs: { class: "pc-schedule-gutter" } },
            ...days.map((day) => {
              const key = isoDay(day);
              const attrs: Record<string, string> = { class: "pc-schedule-head-day", "data-day": key };
              if (key === today) attrs["data-today"] = "";
              return {
                tag: "div",
                attrs,
                children: [
                  { tag: "span", attrs: { class: "pc-schedule-dow" }, text: weekday.format(day) },
                  { tag: "span", attrs: { class: "pc-schedule-dom", ...(key === today ? { "data-today": "" } : {}) }, text: String(day.getDate()) },
                ],
              };
            }),
          ],
        },
        {
          tag: "div",
          attrs: { class: "pc-schedule-allday" },
          children: [
            { tag: "div", attrs: { class: "pc-schedule-gutter" }, text: labels.allDay },
            ...days.map((day) => {
              const key = isoDay(day);
              const items = occs.filter((occ) => (occ.allDay || occ.startDay !== occ.endDay) && overlapsDay(occ, key));
              return {
                tag: "div",
                attrs: { class: "pc-schedule-allday-col", "data-slot": key, "data-allday": "", "data-end": key, "data-day": key },
                children: items.map((occ) => this.#chip(occ, "pc-schedule-allday-event")),
              };
            }),
          ],
        },
        {
          tag: "div",
          attrs: { class: "pc-schedule-scroll" },
          children: [
            {
              tag: "div",
              attrs: { class: "pc-schedule-body" },
              children: [
                {
                  tag: "div",
                  attrs: { class: "pc-schedule-gutter pc-schedule-hours" },
                  children: hours.map((hour) => ({ tag: "div", attrs: { class: "pc-schedule-hour-label", "data-hour": String(hour) }, text: `${pad(hour)}:00` })),
                },
                {
                  tag: "div",
                  attrs: { class: "pc-schedule-cols" },
                  children: days.map((day) => this.#dayColumn(day, hours, occs, today)),
                },
              ],
            },
          ],
        },
      ],
    };
  }

  #dayColumn(day: Date, hours: number[], occs: Occurrence[], today: string): UiNode {
    const key = isoDay(day);
    const hourStart = hours[0] ?? 8;
    const hourEnd = (hours[hours.length - 1] ?? 17) + 1;
    const total = Math.max(1, (hourEnd - hourStart) * 60);
    const slots: UiNode[] = [];
    for (const hour of hours) {
      for (const half of [0, 30]) {
        const startMin = hour * 60 + half;
        const endMin = startMin + 30;
        const start = `${key}T${pad(hour)}:${pad(half)}`;
        const end = endMin >= 24 * 60 ? `${isoDay(addDays(day, 1))}T00:00` : `${key}T${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`;
        slots.push({ tag: "button", attrs: { type: "button", class: "pc-schedule-slot", "data-slot": start, "data-end": end, "aria-label": start } });
      }
    }
    const timed = occs.filter((occ) => timedOnDay(occ, key));
    const packed = packOverlaps(
      timed.filter((occ) => {
        const span = minutesOnDay(occ, key);
        return span.endMin > hourStart * 60 && span.startMin < hourEnd * 60;
      }),
      key,
    );
    const events = packed.map((occ) => {
      const span = minutesOnDay(occ, key);
      const top = ((Math.max(span.startMin, hourStart * 60) - hourStart * 60) / total) * 100;
      const bottom = ((Math.min(span.endMin, hourEnd * 60) - hourStart * 60) / total) * 100;
      const height = Math.max(3, bottom - top);
      const width = 100 / occ.cols;
      const left = occ.col * width;
      return this.#chip(occ, "pc-schedule-event", `top:${top}%;height:${height}%;left:calc(${left}% + 2px);width:calc(${width}% - 4px);--pc-event:${occ.color}`);
    });
    const children: UiNode[] = [
      { tag: "div", attrs: { class: "pc-schedule-slots" }, children: slots },
      { tag: "div", attrs: { class: "pc-schedule-events" }, children: events },
    ];
    if (key === today) {
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      if (nowMin >= hourStart * 60 && nowMin <= hourEnd * 60) {
        const top = ((nowMin - hourStart * 60) / total) * 100;
        children.push({ tag: "div", attrs: { class: "pc-schedule-now", "data-now": "", style: `top:${top}%` } });
      }
    }
    return { tag: "div", attrs: { class: "pc-schedule-col", "data-day": key, ...(key === today ? { "data-today": "" } : {}) }, children };
  }

  #month(): UiNode {
    const focus = this.#day();
    const today = isoDay(new Date());
    const selected = this.date;
    const locale = this.locale || "en-US";
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
    const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
    const offset = (first.getDay() - this.firstDayOfWeek + 7) % 7;
    const occs = this.#occurrences();
    const headers = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(first, -offset + i);
      return { tag: "div", attrs: { class: "pc-schedule-weekday" }, text: weekday.format(day) };
    });
    const cells = Array.from({ length: 42 }, (_, i) => {
      const day = addDays(first, -offset + i);
      const key = isoDay(day);
      const items = occs.filter((occ) => overlapsDay(occ, key));
      const attrs: Record<string, string> = { class: "pc-schedule-cell", "data-slot": key, "data-allday": "", "data-end": key, "data-day": key };
      if (day.getMonth() !== focus.getMonth()) attrs["data-other"] = "";
      if (key === today) attrs["data-today"] = "";
      if (key === selected) attrs["data-selected"] = "";
      const extra = items.length - MONTH_PILLS;
      return {
        tag: "div",
        attrs,
        children: [
          { tag: "span", attrs: { class: "pc-schedule-dom", ...(key === today ? { "data-today": "" } : {}), ...(key === selected ? { "data-selected": "" } : {}) }, text: String(day.getDate()) },
          { tag: "div", attrs: { class: "pc-schedule-pills" }, children: [...items.slice(0, MONTH_PILLS).map((occ) => this.#chip(occ, "pc-schedule-pill")), ...(extra > 0 ? [{ tag: "button", attrs: { type: "button", class: "pc-schedule-more", "data-more": key }, text: `+${extra}` }] : [])] },
          {
            tag: "div",
            attrs: { class: "pc-schedule-dots" },
            children: items.slice(0, MONTH_DOTS).map((occ) => ({ tag: "span", attrs: { class: "pc-schedule-dot", "data-color": occ.color, style: `--pc-event:${occ.color}` } })),
          },
        ],
      };
    });
    const selectedItems = occs.filter((occ) => overlapsDay(occ, selected));
    return {
      tag: "div",
      attrs: { class: "pc-schedule-month" },
      children: [
        { tag: "div", attrs: { class: "pc-schedule-weekdays" }, children: headers },
        { tag: "div", attrs: { class: "pc-schedule-cells" }, children: cells },
        {
          tag: "div",
          attrs: { class: "pc-schedule-daylist" },
          children:
            selectedItems.length > 0
              ? selectedItems.map((occ) => this.#agendaCard(occ))
              : [{ tag: "p", attrs: { class: "pc-schedule-empty" }, text: this.#text().noEvents }],
        },
      ],
    };
  }

  #agenda(): UiNode {
    const labels = this.#text();
    const today = isoDay(new Date());
    const occs = this.#occurrences();
    if (occs.length === 0) {
      return { tag: "div", attrs: { class: "pc-schedule-agenda" }, children: [{ tag: "p", attrs: { class: "pc-schedule-empty" }, text: labels.noEvents }] };
    }
    const groups = new Map<string, Occurrence[]>();
    for (const occ of occs) {
      const list = groups.get(occ.startDay) ?? [];
      list.push(occ);
      groups.set(occ.startDay, list);
    }
    const locale = this.locale || "en-US";
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
    return {
      tag: "ul",
      attrs: { class: "pc-schedule-agenda" },
      children: [...groups.entries()].map(([day, items]) => {
        const date = parseInstant(day).date;
        return {
          tag: "li",
          attrs: { class: "pc-schedule-agenda-day", "data-day": day, ...(day === today ? { "data-today": "" } : {}) },
          children: [
            {
              tag: "div",
              attrs: { class: "pc-schedule-agenda-badge" },
              children: [
                { tag: "span", attrs: { class: "pc-schedule-dow" }, text: weekday.format(date) },
                { tag: "span", attrs: { class: "pc-schedule-dom", ...(day === today ? { "data-today": "" } : {}) }, text: String(date.getDate()) },
              ],
            },
            { tag: "ul", attrs: { class: "pc-schedule-agenda-events" }, children: items.map((occ) => ({ tag: "li", children: [this.#agendaCard(occ)] })) },
          ],
        };
      }),
    };
  }

  #agendaCard(occ: Occurrence): UiNode {
    const labels = this.#text();
    const time = occ.allDay ? labels.allDay : `${this.#time(occ.start)} – ${this.#time(occ.end)}`;
    const children: UiNode[] = [
      { tag: "span", attrs: { class: "pc-schedule-event-time" }, text: time },
      { tag: "span", attrs: { class: "pc-schedule-event-title" }, text: occ.event.title },
    ];
    if (occ.event.location) children.push({ tag: "span", attrs: { class: "pc-schedule-event-location" }, text: occ.event.location });
    if (occ.event.rsvp || occ.event.status) children.push({ tag: "span", attrs: { class: "pc-schedule-event-badge" }, text: occ.event.rsvp ?? occ.event.status ?? "" });
    return {
      tag: "button",
      attrs: {
        type: "button",
        class: "pc-schedule-card",
        "data-event": occ.event.id,
        "data-occ-start": occ.startStamp,
        "data-occ-end": occ.endStamp,
        "data-color": occ.color,
        style: `--pc-event:${occ.color}`,
      },
      children,
    };
  }

  #chip(occ: Occurrence, className: string, style?: string): UiNode {
    const time = occ.allDay ? this.#text().allDay : `${this.#time(occ.start)} – ${this.#time(occ.end)}`;
    const children: UiNode[] = [
      { tag: "span", attrs: { class: "pc-schedule-event-title" }, text: occ.event.title },
      { tag: "span", attrs: { class: "pc-schedule-event-time" }, text: time },
    ];
    if (occ.event.location) children.push({ tag: "span", attrs: { class: "pc-schedule-event-location" }, text: occ.event.location });
    return {
      tag: "button",
      attrs: {
        type: "button",
        class: className,
        "data-event": occ.event.id,
        "data-occ-start": occ.startStamp,
        "data-occ-end": occ.endStamp,
        "data-color": occ.color,
        style: style ?? `--pc-event:${occ.color}`,
      },
      children,
    };
  }

  #time(date: Date): string {
    return new Intl.DateTimeFormat(this.locale || "en-US", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default ScheduleView;
