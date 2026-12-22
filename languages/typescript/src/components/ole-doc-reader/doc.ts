// SPDX-License-Identifier: Apache-2.0
// Word 97–2003 binary reader: FIB, piece table (PlcPcd), CHPX/PAPX, and a basic list table.
import type { NewNode } from "../document-tree/index.js";

/** A run of text with the marks a .doc carries. */
type RichRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; fontFamily?: string; fontSize?: number; color?: string; background?: string };
import { readCompoundStreams, readU16, readU32 } from "./cfb.js";

const CORRUPT = "This .doc file is truncated or corrupted.";
const ENCRYPTED = "This .doc file is encrypted and cannot be opened.";
const FIB_MAGIC = 0xa5ec;
const FLAG_ENCRYPTED = 0x0200;
const FLAG_WHICH_TABLE = 0x0400;

const PAIR_CHPX = 12;
const PAIR_PAPX = 13;
const PAIR_CLX = 33;
const PAIR_LST = 73;
const PAIR_LFO = 74;

/** Windows-1252 bytes 0x80–0x9F that are not Latin-1. */
const CP1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030,
  0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022,
  0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};

type Piece = { cp0: number; cp1: number; fc: number; ansi: boolean };
type Marks = { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean };
type Pap = { known: boolean; istd: number; inTable: boolean; ttp: boolean; ilfo: number; ilvl: number; outline: number | null };
type Span<T> = { lo: number; hi: number; value: T };
type Pair = { fc: number; lcb: number };

const PLAIN_PAP: Pap = { known: false, istd: 0, inTable: false, ttp: false, ilfo: 0, ilvl: 0, outline: null };

/**
 * Decode a binary .doc into the rich-text tree a document-tree loads and the rich-text-editor edits.
 * Encrypted, truncated, and non-OLE files return `{ error }` and never throw.
 */
export function decodeBinaryDoc(bytes: Uint8Array, maxBytes: number): { tree: NewNode } | { error: string } {
  try {
    return decode(bytes, maxBytes);
  } catch {
    return { error: CORRUPT };
  }
}

function decode(bytes: Uint8Array, maxBytes: number): { tree: NewNode } | { error: string } {
  const compound = readCompoundStreams(bytes, maxBytes);
  if ("error" in compound) return compound;
  const word = compound.streams.get("WordDocument");
  if (!word) return { error: "The .doc file has no WordDocument stream." };
  const fib = parseFib(word);
  if ("error" in fib) return fib;
  const table = compound.streams.get(fib.tableName);
  if (!table) return { error: "The .doc file has no table stream." };
  const data = compound.streams.get("Data") ?? null;
  const pieces = parsePieces(table, fib.clx);
  if ("error" in pieces) return pieces;
  if (fib.ccpText > maxBytes) return { error: CORRUPT };
  if (!piecesCover(word, pieces, fib.ccpText)) return { error: CORRUPT };

  const marks = characterSpans(word, table, fib.chpx);
  const paragraphs = paragraphSpans(word, table, fib.papx, data);
  const lists = parseLists(table, fib.lst, fib.lfo);
  const blocks = buildBlocks(word, pieces, fib.ccpText, marks, paragraphs, lists);
  if (!blocks) return { error: CORRUPT };
  return { tree: { id: "root", type: "doc", children: blocks.length > 0 ? blocks : [{ type: "block", props: { style: "paragraph" } }] } };
}

type Fib = { tableName: string; ccpText: number; clx: Pair; chpx: Pair; papx: Pair; lst: Pair; lfo: Pair };

function parseFib(word: Uint8Array): Fib | { error: string } {
  if (word.length < 0x20) return { error: CORRUPT };
  const magic = readU16(word, 0);
  const flags = readU16(word, 0x0a);
  if (magic === null || flags === null) return { error: CORRUPT };
  if (magic !== FIB_MAGIC) return { error: "The WordDocument stream is not a Word 97–2003 document." };
  if (flags & FLAG_ENCRYPTED) return { error: ENCRYPTED };
  const csw = readU16(word, 0x20);
  if (csw === null || csw > 64) return { error: CORRUPT };
  let offset = 0x22 + csw * 2;
  const cslw = readU16(word, offset);
  if (cslw === null || cslw > 128) return { error: CORRUPT };
  offset += 2;
  if (offset + cslw * 4 > word.length) return { error: CORRUPT };
  const ccpText = cslw > 3 ? readU32(word, offset + 12) : 0;
  if (ccpText === null) return { error: CORRUPT };
  offset += cslw * 4;
  const pairs = readU16(word, offset);
  if (pairs === null || pairs > 0x200) return { error: CORRUPT };
  offset += 2;
  if (offset + pairs * 8 > word.length) return { error: CORRUPT };
  const pair = (index: number): Pair => {
    if (index >= pairs) return { fc: 0, lcb: 0 };
    return { fc: readU32(word, offset + index * 8)!, lcb: readU32(word, offset + index * 8 + 4)! };
  };
  return {
    tableName: flags & FLAG_WHICH_TABLE ? "1Table" : "0Table",
    ccpText,
    clx: pair(PAIR_CLX),
    chpx: pair(PAIR_CHPX),
    papx: pair(PAIR_PAPX),
    lst: pair(PAIR_LST),
    lfo: pair(PAIR_LFO),
  };
}

function parsePieces(table: Uint8Array, clx: Pair): Piece[] | { error: string } {
  if (clx.lcb === 0) return { error: "The .doc piece table is missing or corrupted." };
  if (clx.fc > table.length || clx.lcb > table.length - clx.fc) return { error: "The .doc piece table is missing or corrupted." };
  let index = clx.fc;
  const end = clx.fc + clx.lcb;
  while (index < end && table[index] === 1) {
    const cb = readU16(table, index + 1);
    if (cb === null) return { error: CORRUPT };
    index += 3 + cb;
    if (index > end) return { error: CORRUPT };
  }
  if (index >= end || table[index] !== 2) return { error: "The .doc piece table is missing or corrupted." };
  const lcb = readU32(table, index + 1);
  if (lcb === null || lcb < 16 || index + 5 + lcb > end || (lcb - 4) % 12 !== 0) return { error: "The .doc piece table is missing or corrupted." };
  const count = (lcb - 4) / 12;
  const plc = index + 5;
  const pieces: Piece[] = [];
  let previous = readU32(table, plc);
  if (previous === null) return { error: CORRUPT };
  for (let piece = 0; piece < count; piece++) {
    const cp1 = readU32(table, plc + (piece + 1) * 4);
    const raw = readU32(table, plc + (count + 1) * 4 + piece * 8 + 2);
    if (cp1 === null || raw === null || cp1 < previous) return { error: CORRUPT };
    const ansi = (raw & 0x40000000) !== 0;
    const field = raw & 0x3fffffff;
    pieces.push({ cp0: previous, cp1, fc: ansi ? field >>> 1 : field, ansi });
    previous = cp1;
  }
  return pieces;
}

function piecesCover(word: Uint8Array, pieces: Piece[], ccpText: number): boolean {
  for (const piece of pieces) {
    const from = Math.max(piece.cp0, 0);
    const to = Math.min(piece.cp1, ccpText);
    if (to <= from) continue;
    const width = piece.ansi ? 1 : 2;
    const fc = piece.fc + (from - piece.cp0) * width;
    if (fc < 0 || fc + (to - from) * width > word.length) return false;
  }
  return true;
}

function locatePiece(pieces: Piece[], cp: number): number {
  let lo = 0;
  let hi = pieces.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const piece = pieces[mid]!;
    if (cp < piece.cp0) hi = mid - 1;
    else if (cp >= piece.cp1) lo = mid + 1;
    else return mid;
  }
  return -1;
}

function readCp(word: Uint8Array, pieces: Piece[], cp: number): { ch: string; fc: number } | null {
  const index = locatePiece(pieces, cp);
  if (index < 0) return null;
  const piece = pieces[index]!;
  const delta = cp - piece.cp0;
  if (piece.ansi) {
    const fc = piece.fc + delta;
    if (fc < 0 || fc >= word.length) return null;
    const extra = CP1252[word[fc]!];
    return { ch: String.fromCharCode(extra ?? word[fc]!), fc };
  }
  const fc = piece.fc + delta * 2;
  if (fc < 0 || fc + 1 >= word.length) return null;
  return { ch: String.fromCharCode(word[fc]! | (word[fc + 1]! << 8)), fc };
}

function operandLength(sprm: number, bytes: Uint8Array, at: number): number | null {
  const spra = sprm >>> 13;
  if (spra === 0 || spra === 1) return 1;
  if (spra === 2 || spra === 4 || spra === 5) return 2;
  if (spra === 3) return 4;
  if (spra === 7) return 3;
  if (at >= bytes.length) return null;
  if (sprm === 0xd608) {
    const cb = readU16(bytes, at);
    return cb === null ? null : 1 + cb;
  }
  return 1 + bytes[at]!;
}

function applyPap(sprms: Uint8Array, pap: Pap, data: Uint8Array | null, depth = 0): void {
  let index = 0;
  while (index + 2 <= sprms.length) {
    const op = sprms[index]! | (sprms[index + 1]! << 8);
    index += 2;
    const length = operandLength(op, sprms, index);
    if (length === null || index + length > sprms.length) return;
    const arg = sprms.subarray(index, index + length);
    if (op === 0x2416) pap.inTable = arg[0] !== 0;
    else if (op === 0x2417) pap.ttp = arg[0] !== 0;
    else if (op === 0x460b && arg.length >= 2) pap.ilfo = arg[0]! | (arg[1]! << 8);
    else if (op === 0x260a) pap.ilvl = arg[0]!;
    else if (op === 0x2640) pap.outline = arg[0]!;
    else if ((op === 0x6645 || op === 0x6646) && depth === 0 && data && arg.length >= 4) {
      const fc = readU32(arg, 0);
      const cb = fc === null ? null : readU16(data, fc);
      if (fc !== null && cb !== null && fc + 2 + cb <= data.length) applyPap(data.subarray(fc + 2, fc + 2 + cb), pap, null, 1);
    }
    index += length;
  }
}

function onOff(value: number, current: boolean): boolean {
  if (value === 0) return false;
  if (value === 1) return true;
  if (value === 0x80) return current;
  if (value === 0x81) return !current;
  return current;
}

function applyChp(sprms: Uint8Array, marks: Marks): void {
  let index = 0;
  while (index + 2 <= sprms.length) {
    const op = sprms[index]! | (sprms[index + 1]! << 8);
    index += 2;
    const length = operandLength(op, sprms, index);
    if (length === null || index + length > sprms.length) return;
    const value = sprms[index]!;
    if (op === 0x0835) marks.bold = onOff(value, !!marks.bold);
    else if (op === 0x0836) marks.italic = onOff(value, !!marks.italic);
    else if (op === 0x0837) marks.strike = onOff(value, !!marks.strike);
    else if (op === 0x2a3e) marks.underline = value !== 0;
    index += length;
  }
}

function cleanMarks(marks: Marks): Marks {
  const out: Marks = {};
  if (marks.bold) out.bold = true;
  if (marks.italic) out.italic = true;
  if (marks.underline) out.underline = true;
  if (marks.strike) out.strike = true;
  return out;
}

function readPlc(table: Uint8Array, pair: Pair): { lo: number; hi: number; pn: number }[] {
  if (pair.lcb < 12 || pair.fc > table.length || pair.lcb > table.length - pair.fc || (pair.lcb - 4) % 8 !== 0) return [];
  const count = (pair.lcb - 4) / 8;
  const out: { lo: number; hi: number; pn: number }[] = [];
  for (let index = 0; index < count; index++) {
    const lo = readU32(table, pair.fc + index * 4);
    const hi = readU32(table, pair.fc + (index + 1) * 4);
    const pn = readU32(table, pair.fc + (count + 1) * 4 + index * 4);
    if (lo === null || hi === null || pn === null || hi < lo) return [];
    out.push({ lo, hi, pn: pn & 0x003fffff });
  }
  return out;
}

function pageAt(word: Uint8Array, pn: number): Uint8Array | null {
  const offset = pn * 512;
  if (offset + 512 > word.length) return null;
  return word.subarray(offset, offset + 512);
}

function characterSpans(word: Uint8Array, table: Uint8Array, pair: Pair): Span<Marks>[] {
  const spans: Span<Marks>[] = [];
  for (const entry of readPlc(table, pair)) {
    const page = pageAt(word, entry.pn);
    if (!page) continue;
    const count = page[511]!;
    if (count === 0 || (count + 1) * 4 + count > 511) continue;
    for (let run = 0; run < count; run++) {
      const lo = readU32(page, run * 4);
      const hi = readU32(page, (run + 1) * 4);
      if (lo === null || hi === null || hi <= lo) continue;
      const wordOffset = page[(count + 1) * 4 + run]!;
      const marks: Marks = {};
      if (wordOffset !== 0) {
        const at = wordOffset * 2;
        const cb = at < 512 ? page[at]! : 0;
        if (at + 1 + cb <= 512) applyChp(page.subarray(at + 1, at + 1 + cb), marks);
      }
      spans.push({ lo, hi, value: cleanMarks(marks) });
    }
  }
  spans.sort((a, b) => a.lo - b.lo);
  return spans;
}

function paragraphSpans(word: Uint8Array, table: Uint8Array, pair: Pair, data: Uint8Array | null): Span<Pap>[] {
  const spans: Span<Pap>[] = [];
  for (const entry of readPlc(table, pair)) {
    const page = pageAt(word, entry.pn);
    if (!page) continue;
    const count = page[511]!;
    if (count === 0 || (count + 1) * 4 + count * 13 > 511) continue;
    for (let run = 0; run < count; run++) {
      const lo = readU32(page, run * 4);
      const hi = readU32(page, (run + 1) * 4);
      if (lo === null || hi === null || hi <= lo) continue;
      const pap: Pap = { known: true, istd: 0, inTable: false, ttp: false, ilfo: 0, ilvl: 0, outline: null };
      const wordOffset = page[(count + 1) * 4 + run * 13]!;
      if (wordOffset !== 0) {
        const at = wordOffset * 2;
        if (at < 512) {
          const cb = page[at]!;
          let grp: Uint8Array | null = null;
          if (cb === 0 && at + 3 <= 512) {
            const size = readU16(page, at + 1);
            if (size !== null && at + 3 + size <= 512) grp = page.subarray(at + 3, at + 3 + size);
          } else if (cb !== 0) {
            const size = cb * 2 - 1;
            if (at + 1 + size <= 512) grp = page.subarray(at + 1, at + 1 + size);
          }
          if (grp && grp.length >= 2) {
            pap.istd = grp[0]! | (grp[1]! << 8);
            applyPap(grp.subarray(2), pap, data);
          }
        }
      }
      spans.push({ lo, hi, value: pap });
    }
  }
  spans.sort((a, b) => a.lo - b.lo);
  return spans;
}

function parseLists(table: Uint8Array, lst: Pair, lfo: Pair): Map<number, number[]> {
  const byIlfo = new Map<number, number[]>();
  if (lst.lcb < 2 || lfo.lcb < 4 || lst.fc + lst.lcb > table.length || lfo.fc + 4 > table.length) return byIlfo;
  const count = readU16(table, lst.fc);
  if (count === null || 2 + count * 28 > lst.lcb || count > 10000) return byIlfo;
  const defs: { lsid: number; levels: number }[] = [];
  for (let index = 0; index < count; index++) {
    const base = lst.fc + 2 + index * 28;
    const lsid = readU32(table, base);
    if (lsid === null) return byIlfo;
    defs.push({ lsid, levels: table[base + 26]! & 1 ? 1 : 9 });
  }
  let pos = lst.fc + lst.lcb;
  const byLsid = new Map<number, number[]>();
  for (const def of defs) {
    const nfcs: number[] = [];
    for (let level = 0; level < def.levels; level++) {
      if (pos + 28 > table.length) return byIlfo;
      nfcs.push(table[pos + 4]!);
      const cbChpx = table[pos + 24]!;
      const cbPapx = table[pos + 25]!;
      pos += 28 + cbPapx + cbChpx;
      const cch = readU16(table, pos);
      if (cch === null || pos + 2 + cch * 2 > table.length) return byIlfo;
      pos += 2 + cch * 2;
    }
    byLsid.set(def.lsid, nfcs);
  }
  const lfoMac = readU32(table, lfo.fc);
  if (lfoMac === null || lfoMac > 100000 || lfo.fc + 4 + lfoMac * 16 > table.length) return byIlfo;
  for (let index = 0; index < lfoMac; index++) {
    const lsid = readU32(table, lfo.fc + 4 + index * 16);
    if (lsid === null) return byIlfo;
    byIlfo.set(index + 1, byLsid.get(lsid) ?? [23]);
  }
  return byIlfo;
}

function spanAt<T>(spans: Span<T>[], fc: number): T | undefined {
  let lo = 0;
  let hi = spans.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid]!.lo <= fc) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found < 0) return undefined;
  const span = spans[found]!;
  return fc < span.hi ? span.value : undefined;
}

function sameMarks(run: RichRun, marks: Marks): boolean {
  return !!run.bold === !!marks.bold && !!run.italic === !!marks.italic && !!run.underline === !!marks.underline && !!run.strike === !!marks.strike;
}

function pushText(runs: RichRun[], text: string, marks: Marks): void {
  if (!text) return;
  const last = runs[runs.length - 1];
  if (last && !last.fontFamily && !last.fontSize && !last.color && !last.background && sameMarks(last, marks)) {
    last.text += text;
    return;
  }
  const run: RichRun = { text };
  if (marks.bold) run.bold = true;
  if (marks.italic) run.italic = true;
  if (marks.underline) run.underline = true;
  if (marks.strike) run.strike = true;
  runs.push(run);
}

/** Run nodes for the tree (an empty paragraph or cell has none). */
function runsOrEmpty(runs: RichRun[]): NewNode[] {
  return runs.filter((run) => run.text).map((run) => ({ type: "run", props: { ...run } }));
}

function listOrdered(lists: Map<number, number[]>, ilfo: number, ilvl: number): boolean {
  const nfcs = lists.get(ilfo);
  const nfc = nfcs?.[ilvl] ?? nfcs?.[0] ?? 23;
  return nfc !== 23 && nfc !== 255;
}

/** A text block of the tree: a paragraph, a heading (the outline level or a Heading style), or a list item. */
function flowBlock(pap: Pap, runs: RichRun[], lists: Map<number, number[]>): NewNode {
  const children = runsOrEmpty(runs);
  if (pap.ilfo) return { type: "block", props: { style: listOrdered(lists, pap.ilfo, pap.ilvl) ? "number" : "bullet", ...(pap.ilvl ? { listLevel: pap.ilvl } : {}) }, children };
  if (pap.outline !== null && pap.outline <= 8) return { type: "block", props: { style: "heading", level: Math.min(6, pap.outline + 1) }, children };
  if (pap.outline === null && pap.istd >= 1 && pap.istd <= 9) return { type: "block", props: { style: "heading", level: Math.min(6, pap.istd) }, children };
  return { type: "block", props: { style: "paragraph" }, children };
}

/** A table of the tree, with short rows padded to the widest one. */
function padTable(rows: { cells: { runs: RichRun[] }[] }[]): NewNode | null {
  const width = rows.reduce((max, row) => Math.max(max, row.cells.length), 0);
  if (width === 0) return null;
  return {
    type: "table",
    children: rows.map((row) => ({
      type: "row",
      children: [...row.cells, ...Array.from({ length: width - row.cells.length }, () => ({ runs: [] }))].map((cell) => ({ type: "cell", children: runsOrEmpty(cell.runs) })),
    })),
  };
}

function buildBlocks(word: Uint8Array, pieces: Piece[], ccpText: number, marks: Span<Marks>[], paragraphs: Span<Pap>[], lists: Map<number, number[]>): NewNode[] | null {
  const blocks: NewNode[] = [];
  let rows: { cells: { runs: RichRun[] }[] }[] | null = null;
  let cells: { runs: RichRun[] }[] = [];
  let para: RichRun[] = [];
  let field = 0;
  let showField = true;

  const emptyPara = () => para.length === 0 || para.every((run) => run.text === "");

  const flushTable = () => {
    if (cells.length > 0) {
      rows = rows ?? [];
      rows.push({ cells });
      cells = [];
    }
    if (rows && rows.length > 0) {
      const table = padTable(rows);
      if (table) blocks.push(table);
    }
    rows = null;
    cells = [];
  };

  const emitPara = (pap: Pap) => {
    if (rows || cells.length > 0) flushTable();
    blocks.push(flowBlock(pap, para, lists));
    para = [];
  };

  const endRow = () => {
    if (!emptyPara()) cells.push({ runs: para });
    rows = rows ?? [];
    if (cells.length > 0) rows.push({ cells });
    cells = [];
    para = [];
  };

  for (let cp = 0; cp < ccpText; cp++) {
    const read = readCp(word, pieces, cp);
    if (!read) return null;
    const code = read.ch.charCodeAt(0);
    if (code === 0x13) {
      field++;
      showField = false;
      continue;
    }
    if (code === 0x14) {
      if (field) showField = true;
      continue;
    }
    if (code === 0x15) {
      if (field) {
        field--;
        showField = field === 0;
      }
      continue;
    }
    if (field && !showField) continue;

    const pap = spanAt(paragraphs, read.fc) ?? PLAIN_PAP;
    const runMarks = spanAt(marks, read.fc) ?? {};
    if (code === 0x07) {
      if (pap.ttp || (!pap.known && emptyPara() && cells.length > 0)) {
        endRow();
        continue;
      }
      if (!pap.known || pap.inTable) {
        cells.push({ runs: para });
        para = [];
        rows = rows ?? [];
        continue;
      }
      continue;
    }
    if (code === 0x0d || code === 0x0c) {
      if (pap.known && pap.inTable && !pap.ttp) {
        pushText(para, "\n", runMarks);
        continue;
      }
      if (pap.ttp) {
        endRow();
        continue;
      }
      emitPara(pap);
      continue;
    }
    if (code === 0x0b) {
      pushText(para, "\n", runMarks);
      continue;
    }
    if (code < 0x20 && code !== 0x09) continue;
    pushText(para, read.ch, runMarks);
  }

  if (para.length > 0 || rows || cells.length > 0) {
    if (rows || cells.length > 0) {
      if (para.length > 0) cells.push({ runs: para });
      para = [];
      flushTable();
    } else emitPara(PLAIN_PAP);
  }
  return blocks;
}
