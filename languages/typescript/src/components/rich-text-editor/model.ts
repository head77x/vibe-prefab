// SPDX-License-Identifier: Apache-2.0
import type { TreeNode, TreeOp } from "../document-tree/index.js";
import type { UiNode } from "../../interfaces/ui.js";

/**
 * The rich-text tree that a document-tree holds and this editor edits:
 *
 *   root (any type)
 *     block  { style: "paragraph" | "heading" | "bullet" | "number", level?: 1-6, listLevel?, align?,
 *              spaceBefore?, spaceAfter?, indentLeft?, indentRight?, indentFirst? (twips) }   → run | image …
 *     table  { borders?, width? }  → row {} → cell { colSpan?, vMerge?: "restart" | "continue", shading? } → run | image …
 *     run    { text, bold?, italic?, underline?, strike?, color?, background?, fontFamily?, fontSize? }
 *     image  { media, width?, height? (EMU, 914400 an inch), alt? }: a picture in the text, one character wide
 * The root's props.media maps a media name to { contentType, data (base64) } for the pictures.
 *
 * Text lives in runs. Blocks and cells hold runs and are the editor's text slots, in document order.
 * Props the editor does not use stay on their nodes. Other node types at the top level (such as docx-codec's header
 * and footer) are kept and drawn as nothing.
 */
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

/** A run of text, or a picture (text "\uFFFC" with image set: the props of its image node). */
export type RichRun = { text: string; image?: Record<string, unknown> } & RichMark;
export const PICTURE = "\uFFFC";
export type BlockStyle = "paragraph" | "heading" | "bullet" | "number";

/** A run as read from the tree, with the id of its node when it has one. */
type Held = { id?: string; run: RichRun };
type Cell = { id: string; props: Record<string, unknown>; runs: Held[] };
export type Top =
  | { kind: "block"; id?: string; style: BlockStyle; level: number; props: Record<string, unknown>; runs: Held[] }
  | { kind: "table"; id: string; props: Record<string, unknown>; rows: { id: string; cells: Cell[] }[] }
  | { kind: "other"; id: string };
type Media = Record<string, { contentType?: unknown; data?: unknown }>;
/** The editor's working copy of the tree: the root's children as text blocks, tables, and other nodes. */
export type Doc = { root: string; top: Top[]; media: Media };

/** A caret in the document's text slots (blocks and table cells, in order). */
export type RichPoint = { slot: number; offset: number };
export type RichSelection = { anchor: RichPoint; focus: RichPoint };

type Slot = { index: number; top: number; kind: "flow" | "cell"; row?: number; cell?: number };

const MARK_BOOL = ["bold", "italic", "underline", "strike"] as const;
export type BoolMark = (typeof MARK_BOOL)[number];
const STYLES: BlockStyle[] = ["paragraph", "heading", "bullet", "number"];

// ---------- marks ----------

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

/** Marks that are safe to draw: unknown keys, unsafe colors, and odd sizes are dropped. */
export function sanitizeMarks(value: unknown): RichMark {
  const raw = value && typeof value === "object" ? (value as RichMark) : {};
  const marks: RichMark = {};
  const family = safeFamily(raw.fontFamily);
  const size = safeSize(raw.fontSize);
  const color = safeColor(raw.color);
  const background = safeColor(raw.background);
  if (family) marks.fontFamily = family;
  if (size) marks.fontSize = size;
  for (const key of MARK_BOOL) if (raw[key] === true) marks[key] = true;
  if (color) marks.color = color;
  if (background) marks.background = background;
  return marks;
}

export function marksOf(run: RichRun | undefined): RichMark {
  if (!run) return {};
  const { text: _text, image: _image, ...marks } = run;
  return sanitizeMarks(marks);
}

export function runWith(text: string, marks: RichMark, image?: Record<string, unknown>): RichRun {
  return image ? { text: PICTURE, image, ...sanitizeMarks(marks) } : { text, ...sanitizeMarks(marks) };
}

const key = (value: unknown) => JSON.stringify(value, value && typeof value === "object" ? Object.keys(value).sort() : undefined);
const sameMarks = (a: RichMark, b: RichMark) => key(sanitizeMarks(a)) === key(sanitizeMarks(b));
/** Same marks, and the same picture (or both text). */
const sameKind = (a: RichRun, b: RichRun | undefined) => !!b && sameMarks(marksOf(a), marksOf(b)) && key(a.image ?? null) === key(b.image ?? null);

/** Apply a format patch. An empty string clears a color, family, or (with font size 0) the size. */
export function patchMarks(marks: RichMark, patch: RichMark): RichMark {
  const next = { ...marks };
  for (const key of MARK_BOOL) {
    if (typeof patch[key] === "boolean") {
      if (patch[key]) next[key] = true;
      else delete next[key];
    }
  }
  for (const key of ["fontFamily", "fontSize", "color", "background"] as const) {
    if (!(key in patch)) continue;
    if (patch[key]) (next as Record<string, unknown>)[key] = patch[key];
    else delete next[key];
  }
  return sanitizeMarks(next);
}

// ---------- runs ----------

/** Join neighbours with the same marks and drop empty runs (an empty slot has no runs). */
export function mergeRuns(runs: RichRun[]): RichRun[] {
  const out: RichRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = out[out.length - 1];
    if (prev && !prev.image && !run.image && sameMarks(marksOf(prev), marksOf(run))) prev.text += run.text;
    else out.push(runWith(run.text, marksOf(run), run.image));
  }
  return out;
}

export function runsText(runs: RichRun[]): string {
  return runs.map((run) => run.text).join("");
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
    if (text) out.push(runWith(text, marksOf(run), run.image));
  }
  return out;
}

/** The marks that text typed at offset takes: those of the character before it (or the first run at the start). */
export function marksAt(runs: RichRun[], offset: number): RichMark {
  if (runs.length === 0) return {};
  const at = Math.max(0, Math.min(runsText(runs).length, offset));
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
  const mid = takeRuns(runs, from, to).map((run) => runWith(run.text, update(marksOf(run)), run.image));
  return mergeRuns([...takeRuns(runs, 0, from), ...mid, ...takeRuns(runs, to, len)]);
}

/** The previous code point boundary (a surrogate pair is one step). */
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

/** The next code point boundary. */
export function stepForward(text: string, offset: number): number {
  if (offset >= text.length) return text.length;
  const code = text.charCodeAt(offset);
  if (code >= 0xd800 && code <= 0xdbff && offset + 1 < text.length) {
    const tail = text.charCodeAt(offset + 1);
    if (tail >= 0xdc00 && tail <= 0xdfff) return offset + 2;
  }
  return offset + 1;
}

// ---------- reading the tree ----------

const runOf = (node: TreeNode): Held => {
  const props = node.props ?? {};
  if (node.type === "image") return { id: node.id, run: runWith(PICTURE, {}, structuredClone(props)) };
  return { id: node.id, run: runWith(typeof props.text === "string" ? props.text : "", props as RichMark) };
};
const runsIn = (node: TreeNode): Held[] => (node.children ?? []).filter((child) => child.type === "run" || child.type === "image").map(runOf);
const without = (props: Record<string, unknown> | undefined, ...keys: string[]) => {
  const out = { ...(props ?? {}) };
  for (const k of keys) delete out[k];
  return out;
};
const clampLevel = (level: unknown) => Math.max(1, Math.min(6, Number(level) | 0 || 1));

/** The editor's working copy of a rich-text tree (a document-tree snapshot). */
export function fromTree(tree: TreeNode): Doc {
  const top: Top[] = (tree.children ?? []).map((node): Top => {
    if (node.type === "block") {
      const style = STYLES.includes(node.props?.style as BlockStyle) ? (node.props.style as BlockStyle) : "paragraph";
      return { kind: "block", id: node.id, style, level: clampLevel(node.props?.level), props: without(node.props, "style", "level"), runs: runsIn(node) };
    }
    if (node.type === "table") {
      const rows = (node.children ?? [])
        .filter((row) => row.type === "row")
        .map((row) => ({ id: row.id, cells: (row.children ?? []).filter((cell) => cell.type === "cell").map((cell) => ({ id: cell.id, props: { ...(cell.props ?? {}) }, runs: runsIn(cell) })) }));
      return { kind: "table", id: node.id, props: { ...(node.props ?? {}) }, rows };
    }
    return { kind: "other", id: node.id };
  });
  const media = tree.props?.media;
  return { root: tree.id, top, media: media && typeof media === "object" ? (media as Media) : {} };
}

// ---------- slots ----------

export function listSlots(doc: Doc): Slot[] {
  const slots: Slot[] = [];
  doc.top.forEach((item, top) => {
    if (item.kind === "block") slots.push({ index: slots.length, top, kind: "flow" });
    else if (item.kind === "table") item.rows.forEach((row, r) => row.cells.forEach((_, c) => slots.push({ index: slots.length, top, kind: "cell", row: r, cell: c })));
  });
  return slots;
}

function container(doc: Doc, slot: Slot): { runs: Held[]; id?: string } | undefined {
  const item = doc.top[slot.top];
  if (item?.kind === "block") return item;
  if (item?.kind === "table") return item.rows[slot.row ?? 0]?.cells[slot.cell ?? 0];
  return undefined;
}

/** The ids of the tree nodes that hold each slot's text (a block without an id is new). */
export function slotIds(doc: Doc): (string | undefined)[] {
  return listSlots(doc).map((slot) => container(doc, slot)?.id);
}

export function slotRuns(doc: Doc, slot: Slot): RichRun[] {
  return (container(doc, slot)?.runs ?? []).map((held) => held.run);
}

/** Replace a slot's runs. Runs that keep their text and marks keep their nodes. */
function setSlotRuns(doc: Doc, slot: Slot, runs: RichRun[]): void {
  const box = container(doc, slot);
  if (!box) return;
  box.runs = mergeRuns(runs).map((run) => ({ run }));
}

export function plainText(doc: Doc): string {
  return listSlots(doc)
    .map((slot) => runsText(slotRuns(doc, slot)))
    .join("\n");
}

const slotLength = (doc: Doc, slot: Slot) => runsText(slotRuns(doc, slot)).length;

export function clampPoint(doc: Doc, point: RichPoint): RichPoint {
  const slots = listSlots(doc);
  if (slots.length === 0) return { slot: 0, offset: 0 };
  const slot = Math.max(0, Math.min(slots.length - 1, Number(point?.slot) | 0));
  return { slot, offset: Math.max(0, Math.min(slotLength(doc, slots[slot] as Slot), Number(point?.offset) | 0)) };
}

export function clampSelection(doc: Doc, selection: RichSelection): RichSelection {
  return { anchor: clampPoint(doc, selection.anchor), focus: clampPoint(doc, selection.focus ?? selection.anchor) };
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

// ---------- editing (on the working copy) ----------

/** Remove flow slots (text blocks). A document keeps at least one block. */
function removeFlows(doc: Doc, slots: Slot[]): void {
  for (const slot of [...slots].sort((a, b) => b.top - a.top)) doc.top.splice(slot.top, 1);
  if (!doc.top.some((item) => item.kind === "block")) doc.top.push({ kind: "block", style: "paragraph", level: 1, props: {}, runs: [] });
}

/** Delete the selected range. Text blocks the range crosses are merged; table cells are cleared in place. */
export function deleteSelection(doc: Doc, selection: RichSelection): RichSelection {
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
      const from = slot.index === start.slot ? start.offset : 0;
      const to = slot.index === end.slot ? end.offset : slotLength(doc, slot);
      setSlotRuns(doc, slot, deleteInRuns(slotRuns(doc, slot), from, to));
    }
    return caret(start.slot, start.offset);
  }
  const head = takeRuns(slotRuns(doc, first), 0, start.offset);
  const tail = takeRuns(slotRuns(doc, last), end.offset, slotLength(doc, last));
  setSlotRuns(doc, first, [...head, ...tail]);
  removeFlows(doc, touched.slice(1));
  return caret(first.index, start.offset);
}

export function deleteBackward(doc: Doc, selection: RichSelection): RichSelection {
  const { start, collapsed } = rangeOf(selection);
  if (!collapsed) return deleteSelection(doc, selection);
  const slots = listSlots(doc);
  const slot = slots[start.slot];
  if (!slot) return caret(0, 0);
  if (start.offset > 0) {
    const from = stepBackward(runsText(slotRuns(doc, slot)), start.offset);
    setSlotRuns(doc, slot, deleteInRuns(slotRuns(doc, slot), from, start.offset));
    return caret(start.slot, from);
  }
  const prev = slots[start.slot - 1];
  if (!prev || slot.kind !== "flow" || prev.kind !== "flow" || prev.top !== slot.top - 1) {
    // Backspace at the start of a heading or list item first makes it a paragraph, like word processors do.
    const item = doc.top[slot.top];
    if (item?.kind === "block" && item.style !== "paragraph") item.style = "paragraph";
    return caret(start.slot, 0);
  }
  const prevLen = slotLength(doc, prev);
  setSlotRuns(doc, prev, [...slotRuns(doc, prev), ...slotRuns(doc, slot)]);
  removeFlows(doc, [slot]);
  return caret(prev.index, prevLen);
}

export function deleteForward(doc: Doc, selection: RichSelection): RichSelection {
  const { start, collapsed } = rangeOf(selection);
  if (!collapsed) return deleteSelection(doc, selection);
  const slots = listSlots(doc);
  const slot = slots[start.slot];
  if (!slot) return caret(0, 0);
  const text = runsText(slotRuns(doc, slot));
  if (start.offset < text.length) {
    setSlotRuns(doc, slot, deleteInRuns(slotRuns(doc, slot), start.offset, stepForward(text, start.offset)));
    return caret(start.slot, start.offset);
  }
  const next = slots[start.slot + 1];
  if (!next || slot.kind !== "flow" || next.kind !== "flow" || next.top !== slot.top + 1) return caret(start.slot, start.offset);
  setSlotRuns(doc, slot, [...slotRuns(doc, slot), ...slotRuns(doc, next)]);
  removeFlows(doc, [next]);
  return caret(start.slot, start.offset);
}

/** Insert text (no newlines) at the caret. A range is deleted first. `marks` null takes the marks at the caret. */
export function insertText(doc: Doc, selection: RichSelection, text: string, marks: RichMark | null): RichSelection {
  const point = rangeOf(rangeOf(selection).collapsed ? selection : deleteSelection(doc, selection)).start;
  const slot = listSlots(doc)[point.slot];
  if (!slot || !text) return caret(point.slot, point.offset);
  const used = marks ?? marksAt(slotRuns(doc, slot), point.offset);
  setSlotRuns(doc, slot, insertIntoRuns(slotRuns(doc, slot), point.offset, text, used));
  return caret(point.slot, point.offset + text.length);
}

/** Split a text block at the caret; the new block keeps its style. A table cell gains a line break instead. */
export function splitBlock(doc: Doc, selection: RichSelection): RichSelection {
  const point = rangeOf(rangeOf(selection).collapsed ? selection : deleteSelection(doc, selection)).start;
  const slot = listSlots(doc)[point.slot];
  if (!slot) return caret(0, 0);
  const runs = slotRuns(doc, slot);
  if (slot.kind === "cell") {
    setSlotRuns(doc, slot, insertIntoRuns(runs, point.offset, "\n", marksAt(runs, point.offset)));
    return caret(point.slot, point.offset + 1);
  }
  const item = doc.top[slot.top] as Extract<Top, { kind: "block" }>;
  // Enter on an empty list item ends the list, like word processors do.
  if (runs.length === 0 && (item.style === "bullet" || item.style === "number")) {
    item.style = "paragraph";
    return caret(point.slot, 0);
  }
  const tail = takeRuns(runs, point.offset, runsText(runs).length);
  setSlotRuns(doc, slot, takeRuns(runs, 0, point.offset));
  // The new block keeps the paragraph's layout (alignment, spacing, indents), not a page break before it.
  doc.top.splice(slot.top + 1, 0, { kind: "block", style: item.style, level: item.level, props: without(item.props, "pageBreakBefore"), runs: mergeRuns(tail).map((run) => ({ run })) });
  return caret(point.slot + 1, 0);
}

export function formatRange(doc: Doc, selection: RichSelection, update: (marks: RichMark) => RichMark): void {
  const { start, end, collapsed } = rangeOf(selection);
  if (collapsed) return;
  const slots = listSlots(doc);
  for (let index = start.slot; index <= end.slot; index++) {
    const slot = slots[index];
    if (!slot) continue;
    const from = index === start.slot ? start.offset : 0;
    const to = index === end.slot ? end.offset : slotLength(doc, slot);
    if (from < to) setSlotRuns(doc, slot, mapRange(slotRuns(doc, slot), from, to, update));
  }
}

/** Whether every selected character has the mark. */
export function rangeHasMark(doc: Doc, selection: RichSelection, mark: BoolMark): boolean {
  const { start, end, collapsed } = rangeOf(selection);
  if (collapsed) return false;
  const slots = listSlots(doc);
  let saw = false;
  for (let index = start.slot; index <= end.slot; index++) {
    const slot = slots[index];
    if (!slot) continue;
    const from = index === start.slot ? start.offset : 0;
    const to = index === end.slot ? end.offset : slotLength(doc, slot);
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

// ---------- writing back ----------

const runNode = (run: RichRun) => (run.image ? { type: "image", props: { ...run.image } } : { type: "run", props: { ...marksOf(run), text: run.text } });

function runOps(parent: string, before: Held[], after: Held[], ops: TreeOp[]): void {
  const old = before.filter((held) => held.run.text !== "");
  if (old.length === after.length && old.every((held, i) => sameKind(held.run, after[i]?.run))) {
    old.forEach((held, i) => {
      const text = after[i]?.run.text ?? "";
      if (held.id && held.run.text !== text) ops.push({ op: "update", id: held.id, props: { text } });
    });
    if (old.every((held) => held.id)) return;
  }
  for (const held of before) if (held.id) ops.push({ op: "remove", id: held.id });
  after.forEach((held, index) => ops.push({ op: "insert", parent, index, node: runNode(held.run) }));
}

const blockNode = (item: Extract<Top, { kind: "block" }>) => ({
  type: "block",
  props: { ...item.props, style: item.style, ...(item.style === "heading" ? { level: item.level } : {}) },
  children: item.runs.map((held) => runNode(held.run)),
});

/** The document-tree operations that turn `before` into `after` (both working copies of the same tree). */
export function diff(before: Doc, after: Doc): TreeOp[] {
  const ops: TreeOp[] = [];
  const kept = new Set(after.top.map((item) => item.id).filter(Boolean));
  for (const item of before.top) if (item.id && !kept.has(item.id)) ops.push({ op: "remove", id: item.id });
  const old = new Map(before.top.map((item) => [item.id, item]));
  after.top.forEach((item, index) => {
    if (item.kind === "block" && !item.id) return ops.push({ op: "insert", parent: after.root, index, node: blockNode(item) });
    const was = old.get(item.id);
    if (item.kind === "block" && was?.kind === "block") {
      if (was.style !== item.style || (item.style === "heading" && was.level !== item.level)) ops.push({ op: "update", id: item.id as string, props: { style: item.style, level: item.level } });
      runOps(item.id as string, was.runs, item.runs, ops);
    } else if (item.kind === "table" && was?.kind === "table") {
      item.rows.forEach((row, r) => row.cells.forEach((cell, c) => runOps(cell.id, was.rows[r]?.cells[c]?.runs ?? [], cell.runs, ops)));
    }
    return undefined;
  });
  return ops;
}

// ---------- drawing ----------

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

const IMAGE_TYPES = /^image\/(png|jpeg|gif|bmp|webp)$/;
const EMU_PER_PX = 9525;
const TWIP_PER_PX = 15;

/** A picture's data: URL from the document's media, or "" when it is missing or not a safe image. */
function pictureSrc(media: Media, image: Record<string, unknown>): string {
  const file = typeof image.media === "string" ? media[image.media] : undefined;
  const type = typeof file?.contentType === "string" ? file.contentType : "";
  const data = typeof file?.data === "string" ? file.data.replace(/\s+/g, "") : "";
  return IMAGE_TYPES.test(type) && /^[A-Za-z0-9+/]+=*$/.test(data) ? `data:${type};base64,${data}` : "";
}

function textNode(doc: Doc, tag: string, attrs: Record<string, string>, runs: Held[]): UiNode {
  const children: UiNode[] = [];
  for (const { run } of runs) {
    if (run.image) {
      const px = (v: unknown) => (typeof v === "number" && v > 0 ? String(Math.round(v / EMU_PER_PX)) : "");
      const img: Record<string, string> = { "data-char": PICTURE, alt: typeof run.image.alt === "string" ? run.image.alt : "" };
      const src = pictureSrc(doc.media, run.image);
      if (src) img.src = src;
      if (px(run.image.width)) img.width = px(run.image.width);
      if (px(run.image.height)) img.height = px(run.image.height);
      children.push({ tag: "img", attrs: img });
      continue;
    }
    const style = runStyle(run);
    run.text.split("\n").forEach((part, index) => {
      if (index > 0) children.push({ tag: "br", attrs: { "data-char": "\n" } });
      if (part) children.push(style ? { tag: "span", attrs: { style }, text: part } : { tag: "span", text: part });
    });
  }
  // A trailing line break needs a second <br> to show its empty line, and an empty slot one to have a height.
  const last = children[children.length - 1];
  if (!last || last.attrs?.["data-char"] === "\n") children.push({ tag: "br" });
  return { tag, attrs, children };
}

/** CSS for a block's layout props: alignment, spacing, and indents (twips). */
function layoutStyle(props: Record<string, unknown>): string {
  const bits: string[] = [];
  const twips = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v / TWIP_PER_PX) : null);
  if (["left", "center", "right", "justify"].includes(props.align as string)) bits.push(`text-align: ${props.align}`);
  const pairs: [string, string][] = [["spaceBefore", "margin-top"], ["spaceAfter", "margin-bottom"], ["indentLeft", "margin-left"], ["indentRight", "margin-right"], ["indentFirst", "text-indent"]];
  for (const [prop, css] of pairs) {
    const px = twips(props[prop]);
    if (px !== null) bits.push(`${css}: ${px}px`);
  }
  if (typeof props.listLevel === "number" && props.listLevel > 0) bits.push(`margin-left: ${Math.min(9, props.listLevel) * 24}px`);
  return bits.join("; ");
}

const withStyle = (attrs: Record<string, string>, style: string) => (style ? { ...attrs, style } : attrs);

function shade(value: unknown): string {
  if (typeof value !== "string") return "";
  const hex = value.startsWith("#") ? value : `#${value}`;
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex) ? hex : "";
}

/** The element tree both ui adapters draw. Each slot carries data-slot so a caret maps back onto the document. */
export function render(doc: Doc, placeholder: string): UiNode[] {
  let slot = 0;
  const out: UiNode[] = [];
  let list: UiNode | null = null;
  const empty = plainText(doc) === "" && doc.top.filter((item) => item.kind !== "other").length === 1;
  for (const item of doc.top) {
    if (item.kind === "block" && (item.style === "bullet" || item.style === "number")) {
      const tag = item.style === "bullet" ? "ul" : "ol";
      if (!list || list.tag !== tag) out.push((list = { tag, children: [] }));
      (list.children as UiNode[]).push(textNode(doc, "li", withStyle({ "data-slot": String(slot++) }, layoutStyle(item.props)), item.runs));
      continue;
    }
    list = null;
    if (item.kind === "block") {
      const attrs: Record<string, string> = { "data-slot": String(slot++) };
      if (placeholder && empty) attrs["data-placeholder"] = placeholder;
      out.push(textNode(doc, item.style === "heading" ? `h${item.level}` : "p", withStyle(attrs, layoutStyle(item.props)), item.runs));
    } else if (item.kind === "table") {
      const rows = item.rows.map((row) => ({
        tag: "tr",
        children: row.cells.map((cell) => {
          const attrs: Record<string, string> = { "data-slot": String(slot++) };
          const span = Number(cell.props.colSpan);
          if (Number.isInteger(span) && span > 1) attrs.colspan = String(Math.min(span, 63));
          const bits = [cell.props.vMerge === "continue" ? "border-top-color: transparent" : "", shade(cell.props.shading) ? `background-color: ${shade(cell.props.shading)}` : ""].filter(Boolean);
          return textNode(doc, "td", withStyle(attrs, bits.join("; ")), cell.runs);
        }),
      }));
      out.push({ tag: "table", children: [{ tag: "tbody", children: rows }] });
    }
  }
  return out;
}
