// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { ScheduleView } from "./index.js";

type N = { tag: string; text?: string; attrs?: Record<string, string>; children?: N[] };

const walk = (nodes: N[] | undefined, visit: (node: N) => void) => {
  for (const node of nodes ?? []) {
    visit(node);
    walk(node.children, visit);
  }
};

const findAll = (nodes: N[] | undefined, pred: (node: N) => boolean) => {
  const out: N[] = [];
  walk(nodes, (node) => {
    if (pred(node)) out.push(node);
  });
  return out;
};

const texts = (nodes: N[] | undefined) => {
  const out: string[] = [];
  walk(nodes, (node) => {
    if (node.text) out.push(node.text);
  });
  return out;
};

const harness = (props: Record<string, unknown>) =>
  controlHarness(UiMemory, [{ id: "cal", components: [{ key: "schedule", type: ScheduleView, props: { onSelectSlot: PROBE_HANDLER, onSelectEvent: PROBE_HANDLER, onNavigate: PROBE_HANDLER, ...props } }] }]);

test("schedule-view: week grid, agenda, slot and event selection, navigation", async () => {
  const h = harness({
    view: "week",
    date: "2026-12-28",
    hourStart: 9,
    hourEnd: 11,
    events: [
      { id: "e1", title: "Standup", start: "2026-12-28T09:00", end: "2026-12-28T10:00" },
      { id: "e2", title: "Holiday", start: "2026-12-28", end: "2026-12-28", allDay: true },
    ],
  });
  await h.t.program.whenIdle();
  let seen = await h.inspect("cal");
  assert.equal(seen?.attrs["data-view"], "week");
  await h.dispatch("cal", "click", { data: { event: "e1" } });
  await h.dispatch("cal", "click", { data: { slot: "2026-12-28T10:00", end: "2026-12-28T11:00" } });
  assert.equal(h.handled("onSelectEvent")[0]?.sender, "cal");
  assert.equal(h.handled("onSelectEvent")[0]?.id, "e1");
  assert.equal(h.handled("onSelectSlot")[0]?.start, "2026-12-28T10:00");
  await h.call("cal", "schedule", "setView", { view: "agenda" });
  seen = await h.inspect("cal");
  assert.equal(seen?.attrs["data-view"], "agenda");
  await h.call("cal", "schedule", "next");
  assert.equal(h.handled("onNavigate").at(-1)?.date, "2027-01-04");
  await h.dispatch("cal", "click", { data: { view: "month" } });
  assert.equal((await h.inspect("cal"))?.attrs["data-view"], "month");
});

test("schedule-view: UTC ISO timestamps render in local day and week hours", async () => {
  const start = new Date(2026, 11, 29, 10, 0, 0);
  const end = new Date(2026, 11, 29, 11, 0, 0);
  const h = harness({
    view: "week",
    date: "2026-12-29",
    hourStart: 9,
    hourEnd: 12,
    events: [{ id: "utc", title: "KST morning", start: start.toISOString(), end: end.toISOString() }],
  });
  await h.t.program.whenIdle();
  const nodes = (await h.inspect("cal"))?.nodes as N[];
  const events = findAll(nodes, (node) => node.attrs?.["data-event"] === "utc" && node.attrs.class === "pc-schedule-event");
  assert.equal(events.length, 1);
  assert.match(events[0]?.attrs?.style ?? "", /top:/);
  const utcHour = String(start.getUTCHours()).padStart(2, "0");
  if (utcHour !== "10") assert.equal(events[0]?.attrs?.["data-occ-start"]?.includes(`T${utcHour}:`), false);
  assert.equal(events[0]?.attrs?.["data-occ-start"], "2026-12-29T10:00");
  const dateOnly = harness({
    view: "month",
    date: "2026-12-29",
    events: [{ id: "all", title: "Local date", start: "2026-12-29", end: "2026-12-29", allDay: true }],
  });
  await dateOnly.t.program.whenIdle();
  const month = (await dateOnly.inspect("cal"))?.nodes as N[];
  const cell = findAll(month, (node) => node.attrs?.["data-day"] === "2026-12-29" && node.attrs.class === "pc-schedule-cell")[0];
  assert.ok(findAll(cell?.children, (node) => node.attrs?.["data-event"] === "all").length >= 1);
});

test("schedule-view: month navigation clamps the day to the target month", async () => {
  const h = harness({ view: "month", date: "2026-12-31" });
  await h.t.program.whenIdle();
  await h.call("cal", "schedule", "next");
  assert.equal(h.handled("onNavigate").at(-1)?.date, "2027-01-31");
  await h.call("cal", "schedule", "next");
  assert.equal(h.handled("onNavigate").at(-1)?.date, "2027-02-28");
  await h.call("cal", "schedule", "setDate", { date: "2026-12-29" });
  await h.call("cal", "schedule", "next");
  await h.call("cal", "schedule", "next");
  await h.call("cal", "schedule", "next");
  assert.equal(h.handled("onNavigate").at(-1)?.date, "2027-03-28");
});

test("schedule-view: 3-day view, headers, hour gutter, and a single multi-hour block", async () => {
  const h = harness({
    view: "3day",
    date: "2026-12-29",
    hourStart: 9,
    hourEnd: 12,
    events: [{ id: "long", title: "Workshop", start: "2026-12-29T09:00", end: "2026-12-29T11:00", location: "Room A" }],
  });
  await h.t.program.whenIdle();
  const seen = await h.inspect("cal");
  assert.equal(seen?.attrs["data-view"], "3day");
  assert.equal(seen?.attrs["data-cols"], "3");
  const nodes = seen?.nodes as N[];
  assert.equal(findAll(nodes, (node) => node.attrs?.class === "pc-schedule-head-day").length, 3);
  assert.deepEqual(
    findAll(nodes, (node) => Boolean(node.attrs?.["data-hour"])).map((node) => node.text),
    ["09:00", "10:00", "11:00"],
  );
  const blocks = findAll(nodes, (node) => node.attrs?.["data-event"] === "long" && node.attrs.class === "pc-schedule-event");
  assert.equal(blocks.length, 1);
  assert.match(blocks[0]?.attrs?.style ?? "", /height:/);
  assert.ok(texts(blocks[0]?.children).includes("Workshop"));
  await h.call("cal", "schedule", "next");
  assert.equal(h.handled("onNavigate").at(-1)?.date, "2027-01-01");
});

test("schedule-view: overlapping events take side-by-side columns and all-day events sit in the strip", async () => {
  const h = harness({
    view: "day",
    date: "2026-12-29",
    hourStart: 9,
    hourEnd: 12,
    events: [
      { id: "a", title: "A", start: "2026-12-29T10:00", end: "2026-12-29T11:00", color: "#d14343" },
      { id: "b", title: "B", start: "2026-12-29T10:30", end: "2026-12-29T11:30", color: "#1a73e8" },
      { id: "all", title: "Holiday", start: "2026-12-29", end: "2026-12-29", allDay: true, color: "#3d9a5f" },
    ],
  });
  await h.t.program.whenIdle();
  const nodes = (await h.inspect("cal"))?.nodes as N[];
  const a = findAll(nodes, (node) => node.attrs?.["data-event"] === "a" && node.attrs.class === "pc-schedule-event")[0];
  const b = findAll(nodes, (node) => node.attrs?.["data-event"] === "b" && node.attrs.class === "pc-schedule-event")[0];
  assert.ok(a && b);
  assert.notEqual(a.attrs?.style?.match(/left:[^;]+/)?.[0], b.attrs?.style?.match(/left:[^;]+/)?.[0]);
  assert.match(a.attrs?.style ?? "", /--pc-event:#d14343/);
  const allDay = findAll(nodes, (node) => node.attrs?.class === "pc-schedule-allday-col").flatMap((col) => findAll(col.children, (node) => node.attrs?.["data-event"] === "all"));
  assert.equal(allDay.length, 1);
  assert.equal(findAll(nodes, (node) => node.attrs?.["data-event"] === "all" && node.attrs.class === "pc-schedule-event").length, 0);
});

test("schedule-view: recurrence expands daily, weekly, weekdays, and monthly in the visible window", async () => {
  const daily = harness({
    view: "week",
    date: "2026-12-28",
    firstDayOfWeek: 1,
    events: [{ id: "d", title: "Daily", start: "2026-12-28T09:00", end: "2026-12-28T10:00", recurrence: "daily" }],
  });
  await daily.t.program.whenIdle();
  assert.equal(findAll((await daily.inspect("cal"))?.nodes as N[], (node) => node.attrs?.["data-event"] === "d" && node.attrs.class === "pc-schedule-event").length, 7);

  const weekly = harness({
    view: "month",
    date: "2026-12-01",
    events: [{ id: "w", title: "Weekly", start: "2026-12-01T09:00", end: "2026-12-01T10:00", recurrence: "weekly" }],
  });
  await weekly.t.program.whenIdle();
  const weeklyStarts = new Set(findAll((await weekly.inspect("cal"))?.nodes as N[], (node) => node.attrs?.["data-event"] === "w").map((node) => node.attrs?.["data-occ-start"]));
  assert.ok(weeklyStarts.size >= 4);

  const weekdays = harness({
    view: "week",
    date: "2026-12-28",
    firstDayOfWeek: 1,
    events: [{ id: "wd", title: "Weekdays", start: "2026-12-28T09:00", end: "2026-12-28T10:00", recurrence: "weekdays" }],
  });
  await weekdays.t.program.whenIdle();
  assert.equal(findAll((await weekdays.inspect("cal"))?.nodes as N[], (node) => node.attrs?.["data-event"] === "wd" && node.attrs.class === "pc-schedule-event").length, 5);

  const monthly = harness({
    view: "month",
    date: "2026-12-01",
    events: [{ id: "m", title: "Monthly", start: "2026-12-01T09:00", end: "2026-12-01T10:00", recurrence: { freq: "monthly", interval: 1, count: 3 } }],
  });
  await monthly.t.program.whenIdle();
  const monthlyNodes = (await monthly.inspect("cal"))?.nodes as N[];
  const monthlyStarts = new Set(findAll(monthlyNodes, (node) => node.attrs?.["data-event"] === "m").map((node) => node.attrs?.["data-occ-start"]));
  assert.deepEqual([...monthlyStarts].sort(), ["2026-12-01T09:00", "2027-01-01T09:00"]);
  await monthly.dispatch("cal", "click", { data: { event: "m", occStart: "2026-12-01T09:00", occEnd: "2026-12-01T10:00" } });
  assert.equal(monthly.handled("onSelectEvent")[0]?.id, "m");
  assert.equal(monthly.handled("onSelectEvent")[0]?.occurrenceStart, "2026-12-01T09:00");
});

test("schedule-view: calendars hide events and supply default colors", async () => {
  const h = harness({
    view: "day",
    date: "2026-12-29",
    calendars: [
      { id: "work", name: "Work", color: "#1a73e8" },
      { id: "home", name: "Home", color: "#d14343", visible: false },
    ],
    events: [
      { id: "w", title: "Work event", start: "2026-12-29T10:00", end: "2026-12-29T11:00", calendarId: "work" },
      { id: "h", title: "Home event", start: "2026-12-29T11:00", end: "2026-12-29T12:00", calendarId: "home" },
    ],
  });
  await h.t.program.whenIdle();
  let nodes = (await h.inspect("cal"))?.nodes as N[];
  const work = findAll(nodes, (node) => node.attrs?.["data-event"] === "w" && node.attrs.class === "pc-schedule-event")[0];
  assert.equal(work?.attrs?.["data-color"], "#1a73e8");
  assert.equal(findAll(nodes, (node) => node.attrs?.["data-event"] === "h").length, 0);
  await h.call("cal", "schedule", "toggleCalendar", { id: "home" });
  nodes = (await h.inspect("cal"))?.nodes as N[];
  assert.equal(findAll(nodes, (node) => node.attrs?.["data-event"] === "h" && node.attrs.class === "pc-schedule-event").length, 1);
  await h.call("cal", "schedule", "setCalendars", { calendars: [{ id: "work", name: "Work", color: "#1a73e8", visible: false }] });
  nodes = (await h.inspect("cal"))?.nodes as N[];
  assert.equal(findAll(nodes, (node) => node.attrs?.["data-event"] === "w").length, 0);
});

test("schedule-view: localized labels, hidden toolbar, month headers, and agenda groups", async () => {
  const h = harness({
    view: "month",
    date: "2026-12-29",
    locale: "ko-KR",
    events: [{ id: "e1", title: "Standup", start: "2026-12-29T09:00", end: "2026-12-29T10:00", location: "Seoul" }],
  });
  await h.t.program.whenIdle();
  let nodes = (await h.inspect("cal"))?.nodes as N[];
  assert.ok(texts(nodes).includes("오늘"));
  assert.ok(texts(nodes).some((text) => text.includes("2026") && text.includes("12")));
  assert.equal(findAll(nodes, (node) => node.attrs?.class === "pc-schedule-weekday").length, 7);
  assert.ok(findAll(nodes, (node) => node.attrs?.class === "pc-schedule-cell" && node.attrs["data-today"] !== undefined).length >= 0);
  assert.equal(findAll(nodes, (node) => node.attrs?.class === "pc-schedule-daylist").length, 1);
  assert.ok(findAll(nodes, (node) => node.attrs?.class === "pc-schedule-dots").length > 0);

  await h.call("cal", "schedule", "setView", { view: "agenda" });
  nodes = (await h.inspect("cal"))?.nodes as N[];
  assert.equal(nodes.find((node) => node.tag === "ul")?.attrs?.class, "pc-schedule-agenda");
  assert.ok(findAll(nodes, (node) => node.tag === "li" && node.attrs?.class === "pc-schedule-agenda-day").length >= 1);
  assert.ok(texts(nodes).includes("Standup"));
  assert.ok(texts(nodes).includes("Seoul"));

  const hidden = harness({ view: "week", date: "2026-12-29", showToolbar: false, events: [] });
  await hidden.t.program.whenIdle();
  const hiddenNodes = (await hidden.inspect("cal"))?.nodes as N[];
  assert.equal(findAll(hiddenNodes, (node) => node.attrs?.class === "pc-schedule-toolbar").length, 0);
  assert.equal(findAll(hiddenNodes, (node) => node.attrs?.["data-view"] !== undefined).length, 0);

  const empty = harness({ view: "agenda", date: "2026-12-29", events: [] });
  await empty.t.program.whenIdle();
  assert.ok(texts((await empty.inspect("cal"))?.nodes as N[]).includes("No events"));
});
