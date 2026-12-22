// SPDX-License-Identifier: Apache-2.0
import type { UiNode } from "../../interfaces/ui.js";

/** Marks on a run of text. Absent means off; a color is #rgb, #rrggbb, or rgb()/rgba(). */
export type RichMark = {
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  background?: string;
};

export type RichRun = { text: string } & RichMark;

export type RichParagraph = { type: "paragraph"; runs: RichRun[] };
export type RichHeading = { type: "heading"; level: number; runs: RichRun[] };
export type RichList = { type: "list"; ordered: boolean; items: { runs: RichRun[] }[] };
export type RichTable = { type: "table"; rows: { cells: { runs: RichRun[] }[] }[] };
export type RichBlock = RichParagraph | RichHeading | RichList | RichTable;
export type RichDocument = { blocks: RichBlock[] };

/** A caret in the document's text slots (paragraphs, headings, list items, and table cells, in order). */
export type RichPoint = { slot: number; offset: number };
export type RichSelection = { anchor: RichPoint; focus: RichPoint };

export type SlotInfo = {
  index: number;
  block: number;
  kind: "flow" | "cell";
  item?: number;
  row?: number;
  cell?: number;
};

const MARK_BOOL = ["bold", "italic", "underline", "strike"] as const;
type BoolMark = (typeof MARK_BOOL)[number];

export function emptyDocument(): RichDocument {
  return { blocks: [{ type: "paragraph", runs: [{ text: "" }] }] };
}

export function marksOf(run: RichRun | undefined): RichMark {
  if (!run) return {};
  const marks: RichMark = {};
  if (run.fontFamily) marks.fontFamily = run.fontFamily;
  if (run.fontSize) marks.fontSize = run.fontSize;
  if (run.bold) marks.bold = true;
  if (run.italic) marks.italic = true;
  if (run.underline) marks.underline = true;
  if (run.strike) marks.strike = true;
  if (run.color) marks.color = run.color;
  if (run.background) marks.background = run.background;
  return marks;
}

export function runWith(text: string, marks: RichMark): RichRun {
  const run: RichRun = { text };
  if (marks.fontFamily) run.fontFamily = marks.fontFamily;
  if (marks.fontSize) run.fontSize = marks.fontSize;
  if (marks.bold) run.bold = true;
  if (marks.italic) run.italic = true;
  if (marks.underline) run.underline = true;
  if (marks.strike) run.strike = true;
  if (marks.color) run.color = marks.color;
  if (marks.background) run.background = marks.background;
  return run;
}

const sameMarks = (a: RichRun, b: RichRun) =>
  a.fontFamily === b.fontFamily &&
  a.fontSize === b.fontSize &&
  !!a.bold === !!b.bold &&
  !!a.italic === !!b.italic &&
  !!a.underline === !!b.underline &&
  !!a.strike === !!b.strike &&
  a.color === b.color &&
  a.background === b.background;

export function mergeRuns(runs: RichRun[]): RichRun[] {
  const out: RichRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = out[out.length - 1];
    if (prev && sameMarks(prev, run)) prev.text += run.text;
    else out.push(runWith(run.text, marksOf(run)));
  }
  return out.length > 0 ? out : [{ text: "" }];
}

export function runsText(runs: RichRun[]): string {
  return runs.map((run) => run.text).join("");
}

export function listSlots(doc: RichDocument): SlotInfo[] {
  const slots: SlotInfo[] = [];
  doc.blocks.forEach((block, blockIndex) => {
    if (block.type === "paragraph" || block.type === "heading") slots.push({ index: slots.length, block: blockIndex, kind: "flow" });
    else if (block.type === "list") for (let item = 0; item < block.items.length; item++) slots.push({ index: slots.length, block: blockIndex, kind: "flow", item });
    else block.rows.forEach((row, rowIndex) => row.cells.forEach((_, cell) => slots.push({ index: slots.length, block: blockIndex, kind: "cell", row: rowIndex, cell })));
  });
  return slots;
}

export function slotRuns(doc: RichDocument, slot: SlotInfo): RichRun[] {
  const block = doc.blocks[slot.block];
  if (!block) return [{ text: "" }];
  if (block.type === "paragraph" || block.type === "heading") return block.runs;
  if (block.type === "list") return block.items[slot.item ?? 0]?.runs ?? [{ text: "" }];
  const row = block.rows[slot.row ?? 0];
  return row?.cells[slot.cell ?? 0]?.runs ?? [{ text: "" }];
}

export function setSlotRuns(doc: RichDocument, slot: SlotInfo, runs: RichRun[]): void {
  const block = doc.blocks[slot.block];
  if (!block) return;
  const next = mergeRuns(runs);
  if (block.type === "paragraph" || block.type === "heading") block.runs = next;
  else if (block.type === "list" && slot.item !== undefined && block.items[slot.item]) block.items[slot.item]!.runs = next;
  else if (block.type === "table" && slot.row !== undefined && slot.cell !== undefined) {
    const row = block.rows[slot.row];
    if (row?.cells[slot.cell]) row.cells[slot.cell]!.runs = next;
  }
}

export function plainText(doc: RichDocument): string {
  return listSlots(doc)
    .map((slot) => runsText(slotRuns(doc, slot)))
    .join("\n");
}

export function clampPoint(doc: RichDocument, point: RichPoint): RichPoint {
  const slots = listSlots(doc);
  const slot = Math.max(0, Math.min(slots.length - 1, point.slot | 0));
  const info = slots[slot];
  const len = info ? runsText(slotRuns(doc, info)).length : 0;
  return { slot, offset: Math.max(0, Math.min(len, point.offset | 0)) };
}

export function clampSelection(doc: RichDocument, selection: RichSelection): RichSelection {
  return { anchor: clampPoint(doc, selection.anchor), focus: clampPoint(doc, selection.focus) };
}

export function caret(slot: number, offset: number): RichSelection {
  return { anchor: { slot, offset }, focus: { slot, offset } };
}

export function rangeOf(selection: RichSelection): { start: RichPoint; end: RichPoint; collapsed: boolean } {
  const { anchor, focus } = selection;
  const flipped = focus.slot < anchor.slot || (focus.slot === anchor.slot && focus.offset < anchor.offset);
  const start = flipped ? focus : anchor;
  const end = flipped ? anchor : focus;
  return { start, end, collapsed: start.slot === end.slot && start.offset === end.offset };
}

export function stepBackward(text: string, offset: number): number {
  if (offset <= 0) return 0;
  const prev = offset - 1;
  const code = text.charCodeAt(prev);
  if (code >= 0xdc00 && code <= 0xdfff && prev > 0) {
    const lead = text.charCodeAt(prev - 1);
    if (lead >= 0xd800 && lead <= 0xdbff) return prev - 1;
  }
  return prev;
}

export function stepForward(text: string, offset: number): number {
  if (offset >= text.length) return text.length;
  const code = text.charCodeAt(offset);
  if (code >= 0xd800 && code <= 0xdbff && offset + 1 < text.length) {
    const tail = text.charCodeAt(offset + 1);
    if (tail >= 0xdc00 && tail <= 0xdfff) return offset + 2;
  }
  return offset + 1;
}

function takeRuns(runs: RichRun[], start: number, end: number): RichRun[] {
  const out: RichRun[] = [];
  let pos = 0;
  for (const run of runs) {
    const from = pos;
    const to = pos + run.text.length;
    pos = to;
    if (to <= start || from >= end || !run.text) continue;
    const text = run.text.slice(Math.max(0, start - from), Math.max(0, end - from));
    if (text) out.push(runWith(text, marksOf(run)));
  }
  return out;
}

export function marksAt(runs: RichRun[], offset: number): RichMark {
  const len = runsText(runs).length;
  if (len === 0) return marksOf(runs[0]);
  const at = Math.max(0, Math.min(len, offset));
  if (at === 0) return marksOf(runs[0]);
  let pos = 0;
  for (const run of runs) {
    const next = pos + run.text.length;
    if (at > pos && at <= next) return marksOf(run);
    pos = next;
  }
  return marksOf(runs[runs.length - 1]);
}

export function insertIntoRuns(runs: RichRun[], offset: number, text: string, marks: RichMark): RichRun[] {
  if (!text) return mergeRuns(runs);
  const len = runsText(runs).length;
  const at = Math.max(0, Math.min(len, offset));
  return mergeRuns([...takeRuns(runs, 0, at), runWith(text, marks), ...takeRuns(runs, at, len)]);
}

export function deleteInRuns(runs: RichRun[], start: number, end: number): RichRun[] {
  const len = runsText(runs).length;
  const from = Math.max(0, Math.min(len, start));
  const to = Math.max(from, Math.min(len, end));
  return mergeRuns([...takeRuns(runs, 0, from), ...takeRuns(runs, to, len)]);
}

export function mapRange(runs: RichRun[], start: number, end: number, update: (marks: RichMark) => RichMark): RichRun[] {
  const len = runsText(runs).length;
  const from = Math.max(0, Math.min(len, start));
  const to = Math.max(from, Math.min(len, end));
  if (from === to) return mergeRuns(runs);
  const mid = takeRuns(runs, from, to).map((run) => runWith(run.text, update(marksOf(run))));
  return mergeRuns([...takeRuns(runs, 0, from), ...mid, ...takeRuns(runs, to, len)]);
}

function removeSlots(doc: RichDocument, slots: SlotInfo[]): void {
  const sorted = [...slots].sort((a, b) => b.index - a.index);
  for (const slot of sorted) {
    const block = doc.blocks[slot.block];
    if (!block) continue;
    if (block.type === "list" && slot.item !== undefined) {
      block.items.splice(slot.item, 1);
      if (block.items.length === 0) doc.blocks.splice(slot.block, 1);
    } else if (block.type === "paragraph" || block.type === "heading") doc.blocks.splice(slot.block, 1);
  }
  if (doc.blocks.length === 0) doc.blocks.push({ type: "paragraph", runs: [{ text: "" }] });
}

/** Delete the selected range. Flow slots that the range crosses are merged; table cells are cleared in place. */
export function deleteSelection(doc: RichDocument, selection: RichSelection): RichSelection {
  const { start, end, collapsed } = rangeOf(selection);
  if (collapsed) return caret(start.slot, start.offset);
  const slots = listSlots(doc);
  const first = slots[start.slot];
  const last = slots[end.slot];
  if (!first || !last) return caret(start.slot, start.offset);
  if (start.slot === end.slot) {
    setSlotRuns(doc, first, deleteInRuns(slotRuns(doc, first), start.offset, end.offset));
    return caret(start.slot, start.offset);
  }
  const touched = slots.slice(start.slot, end.slot + 1);
  if (touched.some((slot) => slot.kind === "cell")) {
    for (const slot of touched) {
      const len = runsText(slotRuns(doc, slot)).length;
      const from = slot.index === start.slot ? start.offset : 0;
      const to = slot.index === end.slot ? end.offset : len;
      setSlotRuns(doc, slot, deleteInRuns(slotRuns(doc, slot), from, to));
    }
    return caret(start.slot, start.offset);
  }
  const head = takeRuns(slotRuns(doc, first), 0, start.offset);
  const tail = takeRuns(slotRuns(doc, last), end.offset, runsText(slotRuns(doc, last)).length);
  setSlotRuns(doc, first, mergeRuns([...head, ...tail]));
  removeSlots(doc, touched.slice(1));
  return caret(first.index, start.offset);
}

export function deleteBackward(doc: RichDocument, selection: RichSelection): RichSelection {
  const { start, collapsed } = rangeOf(selection);
  if (!collapsed) return deleteSelection(doc, selection);
  const slots = listSlots(doc);
  const slot = slots[start.slot];
  if (!slot) return caret(0, 0);
  if (start.offset > 0) {
    const text = runsText(slotRuns(doc, slot));
    const from = stepBackward(text, start.offset);
    setSlotRuns(doc, slot, deleteInRuns(slotRuns(doc, slot), from, start.offset));
    return caret(start.slot, from);
  }
  const prev = slots[start.slot - 1];
  if (!prev || slot.kind !== "flow" || prev.kind !== "flow") return caret(start.slot, 0);
  const prevLen = runsText(slotRuns(doc, prev)).length;
  setSlotRuns(doc, prev, mergeRuns([...slotRuns(doc, prev), ...slotRuns(doc, slot)]));
  removeSlots(doc, [slot]);
  return caret(prev.index, prevLen);
}

export function deleteForward(doc: RichDocument, selection: RichSelection): RichSelection {
  const { start, collapsed } = rangeOf(selection);
  if (!collapsed) return deleteSelection(doc, selection);
  const slots = listSlots(doc);
  const slot = slots[start.slot];
  if (!slot) return caret(0, 0);
  const text = runsText(slotRuns(doc, slot));
  if (start.offset < text.length) {
    const to = stepForward(text, start.offset);
    setSlotRuns(doc, slot, deleteInRuns(slotRuns(doc, slot), start.offset, to));
    return caret(start.slot, start.offset);
  }
  const next = slots[start.slot + 1];
  if (!next || slot.kind !== "flow" || next.kind !== "flow") return caret(start.slot, start.offset);
  setSlotRuns(doc, slot, mergeRuns([...slotRuns(doc, slot), ...slotRuns(doc, next)]));
  removeSlots(doc, [next]);
  return caret(start.slot, start.offset);
}

/** Insert text at the caret. A range is deleted first. `marks` null inherits the marks at the caret. */
export function insertText(doc: RichDocument, selection: RichSelection, text: string, marks: RichMark | null): RichSelection {
  const collapsed = rangeOf(selection).collapsed ? selection : deleteSelection(doc, selection);
  const point = rangeOf(collapsed).start;
  const slot = listSlots(doc)[point.slot];
  if (!slot) return caret(0, 0);
  const used = marks ?? marksAt(slotRuns(doc, slot), point.offset);
  setSlotRuns(doc, slot, insertIntoRuns(slotRuns(doc, slot), point.offset, text, used));
  return caret(point.slot, point.offset + text.length);
}

/** Split a paragraph, heading, or list item at the caret. A table cell gains a newline instead. */
export function splitBlock(doc: RichDocument, selection: RichSelection): RichSelection {
  const point = rangeOf(selection).collapsed ? rangeOf(selection).start : deleteSelection(doc, selection).anchor;
  const slot = listSlots(doc)[point.slot];
  if (!slot) return caret(0, 0);
  const runs = slotRuns(doc, slot);
  if (slot.kind === "cell") {
    const marks = marksAt(runs, point.offset);
    setSlotRuns(doc, slot, insertIntoRuns(runs, point.offset, "\n", marks));
    return caret(point.slot, point.offset + 1);
  }
  const len = runsText(runs).length;
  const head = takeRuns(runs, 0, point.offset);
  const tail = takeRuns(runs, point.offset, len);
  setSlotRuns(doc, slot, head);
  const block = doc.blocks[slot.block];
  const tailRuns = tail.length > 0 ? tail : [{ text: "" }];
  if (block?.type === "list" && slot.item !== undefined) {
    block.items.splice(slot.item + 1, 0, { runs: tailRuns });
    return caret(point.slot + 1, 0);
  }
  const created: RichBlock = block?.type === "heading" ? { type: "heading", level: block.level, runs: tailRuns } : { type: "paragraph", runs: tailRuns };
  doc.blocks.splice(slot.block + 1, 0, created);
  return caret(point.slot + 1, 0);
}

export function formatRange(doc: RichDocument, selection: RichSelection, update: (marks: RichMark) => RichMark): void {
  const { start, end, collapsed } = rangeOf(selection);
  if (collapsed) return;
  const slots = listSlots(doc);
  for (let index = start.slot; index <= end.slot; index++) {
    const slot = slots[index];
    if (!slot) continue;
    const len = runsText(slotRuns(doc, slot)).length;
    const from = index === start.slot ? start.offset : 0;
    const to = index === end.slot ? end.offset : len;
    if (from >= to) continue;
    setSlotRuns(doc, slot, mapRange(slotRuns(doc, slot), from, to, update));
  }
}

export function rangeHasMark(doc: RichDocument, selection: RichSelection, mark: BoolMark): boolean {
  const { start, end, collapsed } = rangeOf(selection);
  if (collapsed) return false;
  const slots = listSlots(doc);
  let saw = false;
  for (let index = start.slot; index <= end.slot; index++) {
    const slot = slots[index];
    if (!slot) continue;
    const len = runsText(slotRuns(doc, slot)).length;
    const from = index === start.slot ? start.offset : 0;
    const to = index === end.slot ? end.offset : len;
    if (from >= to) continue;
    let pos = 0;
    for (const run of slotRuns(doc, slot)) {
      const next = pos + run.text.length;
      if (next > from && pos < to && run.text) {
        saw = true;
        if (!run[mark]) return false;
      }
      pos = next;
    }
  }
  return saw;
}

const clampLevel = (level: number) => Math.max(1, Math.min(6, level | 0 || 1));

function convertBlock(doc: RichDocument, index: number, type: "paragraph" | "heading" | "list", level: number, ordered: boolean): boolean {
  const block = doc.blocks[index];
  if (!block || block.type === "table") return false;
  if (type === "list") {
    if (block.type === "list") {
      block.ordered = ordered;
      return true;
    }
    doc.blocks.splice(index, 1, { type: "list", ordered, items: [{ runs: block.runs }] });
    return true;
  }
  if (block.type === "list") {
    const made: RichBlock[] = block.items.map((item) => (type === "heading" ? { type: "heading", level, runs: item.runs } : { type: "paragraph", runs: item.runs }));
    doc.blocks.splice(index, 1, ...(made.length > 0 ? made : [{ type: "paragraph" as const, runs: [{ text: "" }] }]));
    return true;
  }
  if (type === "heading") doc.blocks.splice(index, 1, { type: "heading", level, runs: block.runs });
  else doc.blocks.splice(index, 1, { type: "paragraph", runs: block.runs });
  return true;
}

/** Turn the blocks touched by the selection into paragraphs, headings, or a list. Tables are left as they are. */
export function setBlockType(doc: RichDocument, selection: RichSelection, type: "paragraph" | "heading" | "list", options: { level?: number; ordered?: boolean }): boolean {
  const { start, end } = rangeOf(selection);
  const slots = listSlots(doc);
  const blocks = new Set<number>();
  for (let index = start.slot; index <= end.slot; index++) {
    const slot = slots[index];
    if (slot) blocks.add(slot.block);
  }
  const level = clampLevel(options.level ?? 1);
  let converted = false;
  for (const index of [...blocks].sort((a, b) => b - a)) {
    const block = doc.blocks[index];
    const ordered = options.ordered ?? (block?.type === "list" ? block.ordered : false);
    const headingLevel = options.level ?? (block?.type === "heading" ? block.level : 1);
    if (convertBlock(doc, index, type, clampLevel(headingLevel), ordered)) converted = true;
  }
  return converted;
}

export function insertTable(doc: RichDocument, selection: RichSelection, rows: number, columns: number): RichSelection {
  const count = (n: number, fallback: number) => Math.max(1, Math.min(20, Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback));
  const rowCount = count(rows, 2);
  const columnCount = count(columns, 2);
  const slots = listSlots(doc);
  const slot = slots[rangeOf(selection).start.slot] ?? slots[0];
  const table: RichTable = {
    type: "table",
    rows: Array.from({ length: rowCount }, () => ({ cells: Array.from({ length: columnCount }, () => ({ runs: [{ text: "" }] })) })),
  };
  const blockIndex = slot?.block ?? 0;
  const block = doc.blocks[blockIndex];
  const replace = block?.type === "paragraph" && runsText(block.runs) === "";
  doc.blocks.splice(replace ? blockIndex : blockIndex + 1, replace ? 1 : 0, table);
  const placed = listSlots(doc).find((info) => doc.blocks[info.block] === table);
  return caret(placed?.index ?? 0, 0);
}

export function editTable(doc: RichDocument, selection: RichSelection, op: "insertRow" | "deleteRow" | "insertColumn" | "deleteColumn", index?: number): { error?: string } {
  const slot = listSlots(doc)[rangeOf(selection).start.slot];
  if (!slot || slot.kind !== "cell" || slot.row === undefined || slot.cell === undefined) return { error: "The caret is not in a table." };
  const block = doc.blocks[slot.block];
  if (!block || block.type !== "table") return { error: "The caret is not in a table." };
  const rows = block.rows.length;
  const columns = block.rows[0]?.cells.length ?? 0;
  const at = (value: number | undefined, fallback: number, max: number) => Math.max(0, Math.min(max, value === undefined || !Number.isFinite(value) ? fallback : Math.floor(value)));
  if (op === "insertRow") {
    const where = at(index, slot.row + 1, rows);
    block.rows.splice(where, 0, { cells: Array.from({ length: columns }, () => ({ runs: [{ text: "" }] })) });
    return {};
  }
  if (op === "deleteRow") {
    if (rows <= 1) return { error: "A table needs a row." };
    block.rows.splice(at(index, slot.row, rows - 1), 1);
    return {};
  }
  if (op === "insertColumn") {
    const where = at(index, slot.cell + 1, columns);
    for (const row of block.rows) row.cells.splice(where, 0, { runs: [{ text: "" }] });
    return {};
  }
  if (op === "deleteColumn") {
    if (columns <= 1) return { error: "A table needs a column." };
    const where = at(index, slot.cell, columns - 1);
    for (const row of block.rows) row.cells.splice(where, 1);
    return {};
  }
  return { error: "Unknown table edit." };
}

const safeColor = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const color = value.trim();
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color)) return color;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/.test(color)) return color;
  return undefined;
};

const safeFamily = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const family = value.trim();
  if (!family || family.length > 80 || /[;{}<>]/.test(family)) return undefined;
  return family;
};

const safeSize = (value: unknown): number | undefined => {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const size = Math.round(value);
  if (size < 1 || size > 200) return undefined;
  return size;
};

export function sanitizeMarks(value: unknown): RichMark {
  const raw = value && typeof value === "object" ? (value as RichMark) : {};
  const marks: RichMark = {};
  const family = safeFamily(raw.fontFamily);
  const size = safeSize(raw.fontSize);
  const color = safeColor(raw.color);
  const background = safeColor(raw.background);
  if (family) marks.fontFamily = family;
  if (size) marks.fontSize = size;
  if (raw.bold) marks.bold = true;
  if (raw.italic) marks.italic = true;
  if (raw.underline) marks.underline = true;
  if (raw.strike) marks.strike = true;
  if (color) marks.color = color;
  if (background) marks.background = background;
  return marks;
}

/** Apply a format patch. An empty string clears a color, family, or (with font size 0) the size. */
export function patchMarks(marks: RichMark, patch: RichMark): RichMark {
  const next = { ...marks };
  for (const key of MARK_BOOL) {
    if (typeof patch[key] === "boolean") {
      if (patch[key]) next[key] = true;
      else delete next[key];
    }
  }
  if ("fontFamily" in patch) {
    if (patch.fontFamily) next.fontFamily = patch.fontFamily;
    else delete next.fontFamily;
  }
  if ("fontSize" in patch) {
    if (patch.fontSize) next.fontSize = patch.fontSize;
    else delete next.fontSize;
  }
  if ("color" in patch) {
    if (patch.color) next.color = patch.color;
    else delete next.color;
  }
  if ("background" in patch) {
    if (patch.background) next.background = patch.background;
    else delete next.background;
  }
  return next;
}

function normalizeRuns(value: unknown): RichRun[] | null {
  if (!Array.isArray(value)) return null;
  const runs: RichRun[] = [];
  for (const run of value) {
    if (!run || typeof run !== "object" || typeof (run as RichRun).text !== "string") return null;
    runs.push(runWith((run as RichRun).text, sanitizeMarks(run)));
  }
  return mergeRuns(runs);
}

function normalizeBlock(value: unknown): RichBlock | null {
  if (!value || typeof value !== "object") return null;
  const block = value as RichBlock;
  if (block.type === "paragraph") {
    const runs = normalizeRuns(block.runs);
    return runs ? { type: "paragraph", runs } : null;
  }
  if (block.type === "heading") {
    const runs = normalizeRuns(block.runs);
    return runs ? { type: "heading", level: clampLevel(block.level), runs } : null;
  }
  if (block.type === "list") {
    if (!Array.isArray(block.items) || block.items.length === 0) return null;
    const items: { runs: RichRun[] }[] = [];
    for (const item of block.items) {
      const runs = normalizeRuns(item && typeof item === "object" ? (item as { runs?: unknown }).runs : null);
      if (!runs) return null;
      items.push({ runs });
    }
    return { type: "list", ordered: !!block.ordered, items };
  }
  if (block.type === "table") {
    if (!Array.isArray(block.rows) || block.rows.length === 0) return null;
    const width = block.rows[0] && Array.isArray(block.rows[0].cells) ? block.rows[0].cells.length : 0;
    if (width === 0) return null;
    const rows: { cells: { runs: RichRun[] }[] }[] = [];
    for (const row of block.rows) {
      if (!row || !Array.isArray(row.cells) || row.cells.length !== width) return null;
      const cells: { runs: RichRun[] }[] = [];
      for (const cell of row.cells) {
        const runs = normalizeRuns(cell && typeof cell === "object" ? (cell as { runs?: unknown }).runs : null);
        if (!runs) return null;
        cells.push({ runs });
      }
      rows.push({ cells });
    }
    return { type: "table", rows };
  }
  return null;
}

/** Accept a document snapshot, or null when it is not one. */
export function normalizeDocument(value: unknown): RichDocument | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as RichDocument).blocks)) return null;
  const blocks: RichBlock[] = [];
  for (const block of (value as RichDocument).blocks) {
    const parsed = normalizeBlock(block);
    if (!parsed) return null;
    blocks.push(parsed);
  }
  return blocks.length > 0 ? { blocks } : null;
}

const cssFamily = (value: string) =>
  value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => (/^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/.test(part) ? part : `"${part.replace(/"/g, "")}"`))
    .join(", ");

function runStyle(run: RichRun): string {
  const bits: string[] = [];
  if (run.fontFamily) bits.push(`font-family: ${cssFamily(run.fontFamily)}`);
  if (run.fontSize) bits.push(`font-size: ${run.fontSize}px`);
  if (run.bold) bits.push("font-weight: 700");
  if (run.italic) bits.push("font-style: italic");
  const decoration = [run.underline ? "underline" : "", run.strike ? "line-through" : ""].filter(Boolean);
  if (decoration.length > 0) bits.push(`text-decoration: ${decoration.join(" ")}`);
  if (run.color) bits.push(`color: ${run.color}`);
  if (run.background) bits.push(`background-color: ${run.background}`);
  return bits.join("; ");
}

function runNodes(runs: RichRun[]): UiNode[] {
  const nodes: UiNode[] = [];
  for (const run of runs) {
    const style = runStyle(run);
    const parts = run.text.split("\n");
    parts.forEach((part, index) => {
      if (index > 0) nodes.push({ tag: "br" });
      if (!part) return;
      nodes.push(style ? { tag: "span", attrs: { style }, text: part } : { tag: "span", text: part });
    });
  }
  return nodes;
}

function textBlock(tag: string, attrs: Record<string, string>, runs: RichRun[]): UiNode {
  const children = runNodes(runs);
  return { tag, attrs, children: children.length > 0 ? children : [{ tag: "br" }] };
}

/** The element tree both ui adapters draw. Slots carry data-slot so a caret maps back onto the document. */
export function renderDocument(doc: RichDocument, placeholder: string): UiNode[] {
  let slot = 0;
  return doc.blocks.map((block, blockIndex) => {
    const blockAttr = { "data-block": String(blockIndex) };
    if (block.type === "paragraph" || block.type === "heading") {
      const attrs: Record<string, string> = { ...blockAttr, "data-slot": String(slot++) };
      if (placeholder && doc.blocks.length === 1 && block.type === "paragraph" && runsText(block.runs) === "") attrs["data-placeholder"] = placeholder;
      return textBlock(block.type === "heading" ? `h${clampLevel(block.level)}` : "p", attrs, block.runs);
    }
    if (block.type === "list") {
      return {
        tag: block.ordered ? "ol" : "ul",
        attrs: blockAttr,
        children: block.items.map((item) => textBlock("li", { "data-slot": String(slot++) }, item.runs)),
      };
    }
    return {
      tag: "table",
      attrs: blockAttr,
      children: [
        {
          tag: "tbody",
          children: block.rows.map((row, rowIndex) => ({
            tag: "tr",
            attrs: { "data-row": String(rowIndex) },
            children: row.cells.map((cell) => textBlock("td", { "data-slot": String(slot++) }, cell.runs)),
          })),
        },
      ],
    };
  });
}
