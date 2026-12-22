// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import type { NewNode, TreeNode } from "../document-tree/index.js";
import { fromTree as editorDoc, plainText as editorText } from "../rich-text-editor/model.js";
import { OleDocReader } from "./index.js";

const C = { thing: "reader", component: "reader" };
const setup = (props: Record<string, unknown> = {}) =>
  createTestProgram([{ id: "reader", components: [{ key: "reader", type: OleDocReader, props }] }]);

const SECTOR = 512;
const MINI = 64;
const FREE = 0xffffffff;
const END = 0xfffffffe;
const FATSECT = 0xfffffffd;
const DIFSECT = 0xfffffffc;

const write16 = (bytes: Uint8Array, offset: number, value: number) => {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
};
const write32 = (bytes: Uint8Array, offset: number, value: number) => {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
};
const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};
const utf16 = (text: string) => {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i * 2] = code & 0xff;
    out[i * 2 + 1] = code >> 8;
  }
  return out;
};
const CP1252_ENCODE = new Map<number, number>([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88],
  [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93],
  [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
  [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);
const encodeText = (text: string, encoding: "utf16" | "cp1252") => {
  if (encoding === "utf16") return utf16(text);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const mapped = CP1252_ENCODE.get(code);
    if (mapped !== undefined) out[i] = mapped;
    else if (code <= 0xff) out[i] = code;
    else throw new Error(`cannot encode U+${code.toString(16)} as CP1252`);
  }
  return out;
};
const sprm = (op: number, value: number, size: 1 | 2 | 4) => {
  const out = new Uint8Array(2 + size);
  out[0] = op & 0xff;
  out[1] = (op >> 8) & 0xff;
  let rest = value >>> 0;
  for (let i = 0; i < size; i++) {
    out[2 + i] = rest & 0xff;
    rest >>>= 8;
  }
  return out;
};

type MarkRange = { start: number; end: number; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean };
type ParaSpec = {
  parts: { text: string; encoding?: "utf16" | "cp1252" }[];
  istd?: number;
  inTable?: boolean;
  ttp?: boolean;
  ilfo?: number;
  ilvl?: number;
  outline?: number;
  marks?: MarkRange[];
  huge?: boolean;
};

/** A synthetic Word 97 .doc: real CFB sectors, FIB, and a PlcPcd piece table. */
function buildDoc(paras: ParaSpec[], options: { encrypted?: boolean; table?: 0 | 1; lists?: { nfc: number }[]; mini?: boolean; difat?: boolean; includeData?: boolean; corrupt?: "clx" | "magic" } = {}): Uint8Array {
  const singlePiece = paras.every((para) => para.parts.every((part) => (part.encoding ?? "utf16") === (paras[0]?.parts[0]?.encoding ?? "utf16")));
  const encoding = paras[0]?.parts[0]?.encoding ?? "utf16";
  const textBase = 2048;
  let fc = textBase;
  let cp = 0;
  const pieces: { cp0: number; cp1: number; fc: number; ansi: boolean; bytes: Uint8Array }[] = [];
  const placed: { fc0: number; fc1: number; text: string; ansi: boolean; spec: ParaSpec }[] = [];

  const pushPiece = (text: string, pieceEncoding: "utf16" | "cp1252", at: number) => {
    const bytes = encodeText(text, pieceEncoding);
    pieces.push({ cp0: cp, cp1: cp + text.length, fc: at, ansi: pieceEncoding === "cp1252", bytes });
    cp += text.length;
    return bytes.length;
  };

  if (singlePiece && paras.length > 0) {
    const text = paras.map((para) => para.parts.map((part) => part.text).join("")).join("");
    const bytes = encodeText(text, encoding);
    pieces.push({ cp0: 0, cp1: text.length, fc: textBase, ansi: encoding === "cp1252", bytes });
    let local = 0;
    for (const para of paras) {
      const paraText = para.parts.map((part) => part.text).join("");
      const width = encoding === "cp1252" ? 1 : 2;
      const fc0 = textBase + local * width;
      placed.push({ fc0, fc1: fc0 + paraText.length * width, text: paraText, ansi: encoding === "cp1252", spec: para });
      local += paraText.length;
    }
    fc = textBase + bytes.length;
    cp = text.length;
  } else {
    for (const para of paras) {
      const fc0 = fc;
      let paraText = "";
      for (const part of para.parts) {
        const pieceEncoding = part.encoding ?? "utf16";
        const size = pushPiece(part.text, pieceEncoding, fc);
        fc += size;
        paraText += part.text;
      }
      placed.push({ fc0, fc1: fc, text: paraText, ansi: false, spec: para });
    }
  }

  const needsPap = placed.some((para) => para.spec.istd || para.spec.inTable || para.spec.ttp || para.spec.ilfo || para.spec.outline !== undefined || para.spec.huge || para.spec.marks);
  const chpxRuns: { fcStart: number; fcEnd: number; sprms: Uint8Array | null }[] = [];
  for (const para of placed) {
    for (const mark of para.spec.marks ?? []) {
      const fcStart = fcOf(para, mark.start, singlePiece, encoding);
      const fcEnd = fcOf(para, mark.end, singlePiece, encoding);
      if (fcEnd <= fcStart) throw new Error("empty mark");
      const parts = [];
      if (mark.bold) parts.push(sprm(0x0835, 1, 1));
      if (mark.italic) parts.push(sprm(0x0836, 1, 1));
      if (mark.underline) parts.push(sprm(0x2a3e, 1, 1));
      if (mark.strike) parts.push(sprm(0x0837, 1, 1));
      chpxRuns.push({ fcStart, fcEnd, sprms: parts.length ? concat(parts) : null });
    }
  }
  chpxRuns.sort((a, b) => a.fcStart - b.fcStart);
  const covered: { fcStart: number; fcEnd: number; sprms: Uint8Array | null }[] = [];
  for (const run of chpxRuns) {
    const previous = covered[covered.length - 1];
    if (previous && previous.fcEnd < run.fcStart) covered.push({ fcStart: previous.fcEnd, fcEnd: run.fcStart, sprms: null });
    covered.push(run);
  }

  const dataParts: Uint8Array[] = [];
  let dataCursor = 0;
  const hugeAt = new Map<ParaSpec, number>();
  for (const para of placed) {
    if (!para.spec.huge) continue;
    const body = papSprms(para.spec);
    const record = new Uint8Array(2 + body.length);
    write16(record, 0, body.length);
    record.set(body, 2);
    hugeAt.set(para.spec, dataCursor);
    dataParts.push(record);
    dataCursor += record.length;
  }
  const data = dataParts.length > 0 ? concat(dataParts) : options.includeData ? new Uint8Array([1, 2, 3, 4]) : new Uint8Array();

  const papRuns = needsPap
    ? placed.map((para) => ({
        fcStart: para.fc0,
        fcEnd: para.fc1,
        istd: para.spec.istd ?? 0,
        sprms: para.spec.huge ? sprm(0x6645, hugeAt.get(para.spec) ?? 0, 4) : papSprms(para.spec),
      }))
    : [];

  const textEnd = Math.max(fc, textBase);
  const chpxPage = Math.max(Math.ceil(textEnd / SECTOR), 4);
  const papxPage = chpxPage + (covered.length > 0 ? 1 : 0);
  const lastPage = papRuns.length > 0 ? papxPage : covered.length > 0 ? chpxPage : Math.max(Math.ceil(textEnd / SECTOR) - 1, 0);
  const word = new Uint8Array((lastPage + 1) * SECTOR);
  for (const piece of pieces) word.set(piece.bytes, piece.fc);
  let fcChpx = 0;
  let lcbChpx = 0;
  let fcPapx = 0;
  let lcbPapx = 0;
  const tableParts: Uint8Array[] = [];
  if (covered.length > 0) {
    word.set(buildChpxPage(covered), chpxPage * SECTOR);
    const plc = plcPage(covered[0]!.fcStart, covered[covered.length - 1]!.fcEnd, chpxPage);
    fcChpx = 0;
    lcbChpx = plc.length;
    tableParts.push(plc);
  }
  if (papRuns.length > 0) {
    word.set(buildPapxPage(papRuns), papxPage * SECTOR);
    const plc = plcPage(papRuns[0]!.fcStart, papRuns[papRuns.length - 1]!.fcEnd, papxPage);
    fcPapx = tableParts.reduce((sum, part) => sum + part.length, 0);
    lcbPapx = plc.length;
    tableParts.push(plc);
  }

  const clx = buildClx(pieces);
  const fcClx = tableParts.reduce((sum, part) => sum + part.length, 0);
  tableParts.push(clx);

  let fcLst = 0;
  let lcbLst = 0;
  let fcLfo = 0;
  let lcbLfo = 0;
  if (options.lists && options.lists.length > 0) {
    const built = buildLists(options.lists);
    fcLst = tableParts.reduce((sum, part) => sum + part.length, 0);
    lcbLst = built.lst.length;
    tableParts.push(built.lst, built.lvls);
    fcLfo = tableParts.reduce((sum, part) => sum + part.length, 0);
    lcbLfo = built.lfo.length;
    tableParts.push(built.lfo);
  }
  const table = concat(tableParts);
  writeFib(word, {
    ccpText: cp,
    encrypted: options.encrypted,
    which: options.table ?? 1,
    fcClx,
    lcbClx: options.corrupt === "clx" ? table.length + 80 : clx.length,
    fcChpx,
    lcbChpx,
    fcPapx,
    lcbPapx,
    fcLst,
    lcbLst,
    fcLfo,
    lcbLfo,
  });
  if (options.corrupt === "magic") write16(word, 0, 0x1111);

  const streams = [
    { name: "WordDocument", data: word },
    { name: (options.table ?? 1) === 1 ? "1Table" : "0Table", data: table },
  ];
  if (data.length > 0) streams.push({ name: "Data", data });
  return buildCfb(streams, { mini: options.mini !== false, difat: options.difat === true });
}

function fcOf(para: { fc0: number; text: string; spec: ParaSpec }, index: number, singlePiece: boolean, encoding: "utf16" | "cp1252"): number {
  if (singlePiece) return para.fc0 + index * (encoding === "cp1252" ? 1 : 2);
  let cursor = 0;
  let fc = para.fc0;
  for (const part of para.spec.parts) {
    const width = (part.encoding ?? "utf16") === "cp1252" ? 1 : 2;
    if (index <= cursor + part.text.length) return fc + (index - cursor) * width;
    cursor += part.text.length;
    fc += part.text.length * width;
  }
  return fc;
}

function papSprms(spec: ParaSpec): Uint8Array {
  const parts: Uint8Array[] = [];
  if (spec.inTable) parts.push(sprm(0x2416, 1, 1));
  if (spec.ttp) parts.push(sprm(0x2417, 1, 1));
  if (spec.ilfo) parts.push(sprm(0x460b, spec.ilfo, 2));
  if (spec.ilvl) parts.push(sprm(0x260a, spec.ilvl, 1));
  if (spec.outline !== undefined) parts.push(sprm(0x2640, spec.outline, 1));
  return parts.length ? concat(parts) : new Uint8Array();
}

function buildClx(pieces: { cp0: number; cp1: number; fc: number; ansi: boolean }[]): Uint8Array {
  const count = pieces.length;
  const lcb = 12 * count + 4;
  const out = new Uint8Array(5 + lcb);
  out[0] = 2;
  write32(out, 1, lcb);
  write32(out, 5, pieces[0]?.cp0 ?? 0);
  for (let i = 0; i < count; i++) write32(out, 5 + (i + 1) * 4, pieces[i]!.cp1);
  const pcd = 5 + (count + 1) * 4;
  for (let i = 0; i < count; i++) {
    const piece = pieces[i]!;
    const raw = piece.ansi ? ((piece.fc << 1) | 0x40000000) >>> 0 : piece.fc >>> 0;
    write32(out, pcd + i * 8 + 2, raw);
  }
  return out;
}

function plcPage(lo: number, hi: number, pn: number): Uint8Array {
  const out = new Uint8Array(12);
  write32(out, 0, lo);
  write32(out, 4, hi);
  write32(out, 8, pn);
  return out;
}

function buildChpxPage(runs: { fcStart: number; fcEnd: number; sprms: Uint8Array | null }[]): Uint8Array {
  const page = new Uint8Array(512);
  const count = runs.length;
  for (let i = 0; i < count; i++) write32(page, i * 4, runs[i]!.fcStart);
  write32(page, count * 4, runs[count - 1]!.fcEnd);
  let cursor = 510;
  const offsets = new Array<number>(count).fill(0);
  for (let i = count - 1; i >= 0; i--) {
    const body = runs[i]!.sprms;
    if (!body || body.length === 0) continue;
    const total = 1 + body.length + ((1 + body.length) % 2);
    cursor -= total;
    if (cursor % 2) cursor -= 1;
    if (cursor < (count + 1) * 4 + count) throw new Error("CHPX page overflow");
    page[cursor] = body.length;
    page.set(body, cursor + 1);
    offsets[i] = cursor / 2;
  }
  for (let i = 0; i < count; i++) page[(count + 1) * 4 + i] = offsets[i]!;
  page[511] = count;
  return page;
}

function buildPapxPage(paras: { fcStart: number; fcEnd: number; istd: number; sprms: Uint8Array }[]): Uint8Array {
  const page = new Uint8Array(512);
  const count = paras.length;
  for (let i = 0; i < count; i++) write32(page, i * 4, paras[i]!.fcStart);
  write32(page, count * 4, paras[count - 1]!.fcEnd);
  let cursor = 510;
  const offsets = new Array<number>(count);
  for (let i = count - 1; i >= 0; i--) {
    const raw = new Uint8Array(2 + paras[i]!.sprms.length);
    write16(raw, 0, paras[i]!.istd);
    raw.set(paras[i]!.sprms, 2);
    const grpLen = raw.length % 2 === 0 ? raw.length + 1 : raw.length;
    const cb = (grpLen + 1) / 2;
    cursor -= cb * 2;
    if (cursor < (count + 1) * 4 + count * 13) throw new Error("PAPX page overflow");
    page[cursor] = cb;
    page.set(raw, cursor + 1);
    offsets[i] = cursor / 2;
  }
  for (let i = 0; i < count; i++) page[(count + 1) * 4 + i * 13] = offsets[i]!;
  page[511] = count;
  return page;
}

function buildLists(lists: { nfc: number }[]): { lst: Uint8Array; lvls: Uint8Array; lfo: Uint8Array } {
  const lst = new Uint8Array(2 + lists.length * 28);
  write16(lst, 0, lists.length);
  const levels: Uint8Array[] = [];
  for (let i = 0; i < lists.length; i++) {
    const base = 2 + i * 28;
    write32(lst, base, 1000 + i);
    lst[base + 26] = 1;
    const level = new Uint8Array(30);
    level[4] = lists[i]!.nfc;
    levels.push(level);
  }
  const lfo = new Uint8Array(4 + lists.length * 16);
  write32(lfo, 0, lists.length);
  for (let i = 0; i < lists.length; i++) write32(lfo, 4 + i * 16, 1000 + i);
  return { lst, lvls: concat(levels), lfo };
}

function writeFib(word: Uint8Array, info: { ccpText: number; encrypted?: boolean; which: 0 | 1; fcClx: number; lcbClx: number; fcChpx: number; lcbChpx: number; fcPapx: number; lcbPapx: number; fcLst: number; lcbLst: number; fcLfo: number; lcbLfo: number }): void {
  write16(word, 0, 0xa5ec);
  write16(word, 2, 0x00c1);
  let flags = 0;
  if (info.encrypted) flags |= 0x0200;
  if (info.which === 1) flags |= 0x0400;
  write16(word, 0x0a, flags);
  write16(word, 0x20, 0x000e);
  write16(word, 0x3e, 0x0016);
  write32(word, 0x4c, info.ccpText);
  write16(word, 0x98, 75);
  const put = (index: number, fc: number, lcb: number) => {
    write32(word, 0x9a + index * 8, fc);
    write32(word, 0x9a + index * 8 + 4, lcb);
  };
  put(12, info.fcChpx, info.lcbChpx);
  put(13, info.fcPapx, info.lcbPapx);
  put(33, info.fcClx, info.lcbClx);
  put(73, info.fcLst, info.lcbLst);
  put(74, info.fcLfo, info.lcbLfo);
}

function buildCfb(streams: { name: string; data: Uint8Array }[], options: { mini: boolean; difat: boolean }): Uint8Array {
  const fat = new Uint32Array(128);
  fat.fill(FREE);
  let cursor = 0;
  const difatAt = options.difat ? cursor++ : -1;
  const fatAt = cursor++;
  const mini = options.mini && streams.some((stream) => stream.data.length > 0);
  const allocs: { name: string; start: number; size: number }[] = [];
  const blobs: { sec: number; data: Uint8Array }[] = [];
  let rootStart = END;
  let rootSize = 0;
  let miniFatAt = -1;

  const dirCount = Math.ceil((1 + streams.length) * 128 / SECTOR);
  if (mini) {
    let miniSector = 0;
    const parts: Uint8Array[] = [];
    for (const stream of streams) {
      const count = stream.data.length === 0 ? 0 : Math.ceil(stream.data.length / MINI);
      const padded = new Uint8Array(count * MINI);
      padded.set(stream.data);
      parts.push(padded);
      allocs.push({ name: stream.name, start: count === 0 ? END : miniSector, size: stream.data.length });
      miniSector += count;
    }
    if (miniSector > 128) throw new Error("mini stream exceeds one MiniFAT sector");
    miniFatAt = cursor++;
    const dirAt = cursor;
    cursor += dirCount;
    const dataAt = cursor;
    const miniStream = concat(parts);
    const dataCount = Math.ceil(miniStream.length / SECTOR);
    cursor += dataCount;
    const miniFat = new Uint32Array(128);
    miniFat.fill(FREE);
    let at = 0;
    for (const stream of streams) {
      if (stream.data.length === 0) continue;
      const count = Math.ceil(stream.data.length / MINI);
      for (let i = 0; i < count; i++) miniFat[at + i] = i + 1 < count ? at + i + 1 : END;
      at += count;
    }
    const miniFatBytes = new Uint8Array(SECTOR);
    for (let i = 0; i < 128; i++) write32(miniFatBytes, i * 4, miniFat[i]!);
    blobs.push({ sec: miniFatAt, data: miniFatBytes });
    for (let i = 0; i < dataCount; i++) {
      const chunk = new Uint8Array(SECTOR);
      chunk.set(miniStream.subarray(i * SECTOR, (i + 1) * SECTOR));
      blobs.push({ sec: dataAt + i, data: chunk });
      fat[dataAt + i] = i + 1 < dataCount ? dataAt + i + 1 : END;
    }
    fat[miniFatAt] = END;
    rootStart = dataCount ? dataAt : END;
    rootSize = miniStream.length;
    chainDirectory(fat, dirAt, dirCount);
    return finishCfb(cursor, fat, fatAt, difatAt, dirAt, miniFatAt, 4096, allocs, rootStart, rootSize, blobs);
  }

  const dirAt = cursor;
  cursor += dirCount;
  for (const stream of streams) {
    if (stream.data.length === 0) {
      allocs.push({ name: stream.name, start: END, size: 0 });
      continue;
    }
    const count = Math.ceil(stream.data.length / SECTOR);
    allocs.push({ name: stream.name, start: cursor, size: stream.data.length });
    for (let i = 0; i < count; i++) {
      const chunk = new Uint8Array(SECTOR);
      chunk.set(stream.data.subarray(i * SECTOR, (i + 1) * SECTOR));
      blobs.push({ sec: cursor + i, data: chunk });
      fat[cursor + i] = i + 1 < count ? cursor + i + 1 : END;
    }
    cursor += count;
  }
  chainDirectory(fat, dirAt, dirCount);
  return finishCfb(cursor, fat, fatAt, difatAt, dirAt, -1, 0, allocs, END, 0, blobs);
}

function chainDirectory(fat: Uint32Array, dirAt: number, count: number) {
  for (let i = 0; i < count; i++) fat[dirAt + i] = i + 1 < count ? dirAt + i + 1 : END;
}

function finishCfb(total: number, fat: Uint32Array, fatAt: number, difatAt: number, dirAt: number, miniFatAt: number, cutoff: number, allocs: { name: string; start: number; size: number }[], rootStart: number, rootSize: number, blobs: { sec: number; data: Uint8Array }[]): Uint8Array {
  if (total > 120) throw new Error("fixture needs more than one FAT sector");
  if (difatAt >= 0) fat[difatAt] = DIFSECT;
  fat[fatAt] = FATSECT;
  const file = new Uint8Array((1 + total) * SECTOR);
  file.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  write16(file, 0x18, 0x003e);
  write16(file, 0x1a, 3);
  write16(file, 0x1c, 0xfffe);
  write16(file, 0x1e, 9);
  write16(file, 0x20, 6);
  write32(file, 0x2c, 1);
  write32(file, 0x30, dirAt);
  write32(file, 0x38, cutoff);
  write32(file, 0x3c, miniFatAt >= 0 ? miniFatAt : END);
  write32(file, 0x40, miniFatAt >= 0 ? 1 : 0);
  if (difatAt >= 0) {
    write32(file, 0x44, difatAt);
    write32(file, 0x48, 1);
    for (let i = 0; i < 109; i++) write32(file, 0x4c + i * 4, FREE);
    const difat = new Uint8Array(SECTOR);
    difat.fill(0xff);
    write32(difat, 0, fatAt);
    write32(difat, 508, END);
    file.set(difat, (difatAt + 1) * SECTOR);
  } else {
    write32(file, 0x44, END);
    write32(file, 0x48, 0);
    write32(file, 0x4c, fatAt);
    for (let i = 1; i < 109; i++) write32(file, 0x4c + i * 4, FREE);
  }
  const fatBytes = new Uint8Array(SECTOR);
  for (let i = 0; i < 128; i++) write32(fatBytes, i * 4, fat[i]!);
  file.set(fatBytes, (fatAt + 1) * SECTOR);
  for (const blob of blobs) file.set(blob.data, (blob.sec + 1) * SECTOR);

  const directory = new Uint8Array(Math.ceil((1 + allocs.length) * 128 / SECTOR) * SECTOR);
  writeEntry(directory, 0, "Root Entry", 5, rootStart, rootSize, allocs.length > 0 ? 1 : END);
  allocs.forEach((alloc, index) => writeEntry(directory, index + 1, alloc.name, 2, alloc.start, alloc.size, END));
  for (let i = 0; i < directory.length / SECTOR; i++) file.set(directory.subarray(i * SECTOR, (i + 1) * SECTOR), (dirAt + 1 + i) * SECTOR);
  return file;
}

function writeEntry(dir: Uint8Array, index: number, name: string, type: number, start: number, size: number, child: number) {
  const entry = dir.subarray(index * 128, index * 128 + 128);
  for (let i = 0; i < name.length; i++) {
    entry[i * 2] = name.charCodeAt(i) & 0xff;
    entry[i * 2 + 1] = name.charCodeAt(i) >> 8;
  }
  write16(entry, 64, (name.length + 1) * 2);
  entry[66] = type;
  write32(entry, 68, END);
  write32(entry, 72, END);
  write32(entry, 76, child);
  write32(entry, 116, start);
  write32(entry, 120, size);
}

const para = (text: string, extra: Omit<ParaSpec, "parts"> = {}, encoding: "utf16" | "cp1252" = "utf16"): ParaSpec => ({ parts: [{ text, encoding }], ...extra });

/** A compact view of the answered tree for assertions: blocks with their runs, lists grouped, empty runs as "". */
type View = { blocks: unknown[] };
function viewOf(tree: NewNode | undefined): View | undefined {
  if (!tree) return undefined;
  const runs = (node: NewNode) => {
    const list = (node.children ?? []).filter((c) => c.type === "run").map((c) => ({ ...c.props }));
    return list.length > 0 ? list : [{ text: "" }];
  };
  const blocks: { type: string; ordered?: boolean; items?: unknown[] }[] = [];
  for (const node of tree.children ?? []) {
    const props = node.props ?? {};
    if (node.type === "table") blocks.push({ type: "table", rows: (node.children ?? []).map((row) => ({ cells: (row.children ?? []).map((cell) => ({ runs: runs(cell) })) })) } as never);
    else if (props.style === "bullet" || props.style === "number") {
      const ordered = props.style === "number";
      const last = blocks[blocks.length - 1];
      if (last?.type === "list" && last.ordered === ordered) last.items?.push({ runs: runs(node) });
      else blocks.push({ type: "list", ordered, items: [{ runs: runs(node) }] });
    } else if (props.style === "heading") blocks.push({ type: "heading", level: props.level, runs: runs(node) } as never);
    else blocks.push({ type: "paragraph", runs: runs(node) } as never);
  }
  return { blocks };
}
const plainText = (tree: NewNode | undefined) => editorText(editorDoc(withIds(tree as NewNode)));
let ids = 0;
const withIds = (node: NewNode): TreeNode => ({ id: node.id ?? `n${ids++}`, type: node.type, props: node.props ?? {}, children: (node.children ?? []).map(withIds) });

async function decoded(bytes: Uint8Array | string | number[] | ArrayBuffer, props: Record<string, unknown> = {}) {
  const program = setup(props);
  await program.request(C, "decodeDoc", { bytes, reply: program.replyTo("out") });
  assert.deepEqual(program.errors, []);
  const payload = (program.payloads("out")[0] ?? {}) as { tree?: NewNode; sourceFormat?: string; readOnlySource?: boolean; error?: string };
  return (payload.tree ? { ...payload, document: viewOf(payload.tree) } : payload) as typeof payload & { document?: View };
}

test("reads Korean UTF-16LE paragraphs from a mini-stream compound file", async () => {
  const bytes = buildDoc([para("첫째\r"), para("둘째\r"), para("셋째\r")], { includeData: true, difat: true });
  const payload = await decoded(bytes);
  assert.equal(payload.sourceFormat, "doc");
  assert.equal(payload.readOnlySource, true);
  assert.deepEqual(payload.document, {
    blocks: [
      { type: "paragraph", runs: [{ text: "첫째" }] },
      { type: "paragraph", runs: [{ text: "둘째" }] },
      { type: "paragraph", runs: [{ text: "셋째" }] },
    ],
  });
  assert.equal(plainText(payload.tree), "첫째\n둘째\n셋째");
});

test("reads CP1252 text, including bytes that are not Latin-1, from regular sectors and from base64", async () => {
  const bytes = buildDoc([para("Café €\r", {}, "cp1252")], { mini: false, table: 0 });
  const payload = await decoded(bytes);
  assert.deepEqual(payload.document, { blocks: [{ type: "paragraph", runs: [{ text: "Café €" }] }] });
  const encoded = Buffer.from(bytes).toString("base64");
  const fromBase64 = await decoded(encoded);
  assert.ok(fromBase64.document);
  assert.equal(plainText(fromBase64.tree), "Café €");
  const fromBuffer = await decoded(bytes.slice().buffer);
  assert.equal(fromBuffer.sourceFormat, "doc");
});

test("joins a UTF-16LE piece and a CP1252 piece into one paragraph", async () => {
  const bytes = buildDoc([{ parts: [{ text: "한글", encoding: "utf16" }, { text: " Café\r", encoding: "cp1252" }] }]);
  const payload = await decoded(bytes);
  assert.deepEqual(payload.document, { blocks: [{ type: "paragraph", runs: [{ text: "한글 Café" }] }] });
});

test("splits cells and rows on 0x07 when the file has no paragraph properties", async () => {
  const bytes = buildDoc([para("A\u0007B\u0007\u0007C\u0007D\u0007\u0007")]);
  const payload = await decoded(bytes);
  assert.deepEqual(payload.document, {
    blocks: [{
      type: "table",
      rows: [
        { cells: [{ runs: [{ text: "A" }] }, { runs: [{ text: "B" }] }] },
        { cells: [{ runs: [{ text: "C" }] }, { runs: [{ text: "D" }] }] },
      ],
    }],
  });
});

test("reads headings, character marks, lists, and an empty table cell", async () => {
  const bytes = buildDoc(
    [
      para("제목\r", { istd: 1 }),
      para("Ab\r", { marks: [{ start: 0, end: 1, bold: true, italic: true }, { start: 1, end: 2, underline: true, strike: true }] }),
      para("항목\r", { ilfo: 1 }),
      para("One\r", { ilfo: 2 }),
      para("가\u0007", { inTable: true }),
      para("\u0007", { inTable: true }),
      para("나\u0007", { inTable: true, ttp: true }),
    ],
    { lists: [{ nfc: 23 }, { nfc: 0 }] },
  );
  const payload = await decoded(bytes);
  assert.deepEqual(payload.document, {
    blocks: [
      { type: "heading", level: 1, runs: [{ text: "제목" }] },
      { type: "paragraph", runs: [{ text: "A", bold: true, italic: true }, { text: "b", underline: true, strike: true }] },
      { type: "list", ordered: false, items: [{ runs: [{ text: "항목" }] }] },
      { type: "list", ordered: true, items: [{ runs: [{ text: "One" }] }] },
      { type: "table", rows: [{ cells: [{ runs: [{ text: "가" }] }, { runs: [{ text: "" }] }, { runs: [{ text: "나" }] }] }] },
    ],
  });
  assert.equal(plainText(payload.tree), "제목\nAb\n항목\nOne\n가\n\n나");
});

test("follows sprmPHugePapx into the Data stream for table flags", async () => {
  const bytes = buildDoc([
    para("A\u0007", { inTable: true, huge: true }),
    para("B\u0007", { inTable: true, huge: true }),
    para("\u0007", { inTable: true, ttp: true, huge: true }),
  ]);
  const payload = await decoded(bytes);
  assert.deepEqual(payload.document, {
    blocks: [{ type: "table", rows: [{ cells: [{ runs: [{ text: "A" }] }, { runs: [{ text: "B" }] }] }] }],
  });
});

test("turns soft breaks, page breaks, and field codes into editor text", async () => {
  const bytes = buildDoc([para("Line1\u000bLine2\r"), para("A\u000c"), para("B\r"), para("\u0013 HYPERLINK \u0014visible\u0015\r"), para("A\u0001B\r")]);
  const payload = await decoded(bytes);
  assert.deepEqual(payload.document, {
    blocks: [
      { type: "paragraph", runs: [{ text: "Line1\nLine2" }] },
      { type: "paragraph", runs: [{ text: "A" }] },
      { type: "paragraph", runs: [{ text: "B" }] },
      { type: "paragraph", runs: [{ text: "visible" }] },
      { type: "paragraph", runs: [{ text: "AB" }] },
    ],
  });
});

test("an outline level marks a heading even when the style index is normal", async () => {
  const bytes = buildDoc([para("절\r", { istd: 0, outline: 1 })]);
  const payload = await decoded(bytes);
  assert.deepEqual(payload.document, { blocks: [{ type: "heading", level: 2, runs: [{ text: "절" }] }] });
});

test("reports an encrypted document without throwing", async () => {
  const bytes = buildDoc([para("secret\r")], { encrypted: true });
  const payload = await decoded(bytes);
  assert.deepEqual(payload, { error: "This .doc file is encrypted and cannot be opened." });
});

test("reports a non-OLE file, a truncated compound file, and other corrupt input without throwing", async () => {
  const zip = await decoded(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]));
  assert.equal(zip.error, "This file is not an OLE Compound File.");
  assert.equal((await decoded(new Uint8Array())).error, "This file is not an OLE Compound File.");
  assert.equal((await decoded("not base64 !!!")).error, "The document needs bytes.");

  const signature = new Uint8Array(8);
  signature.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assert.equal((await decoded(signature)).error, "This .doc file is truncated or corrupted.");

  const headerOnly = new Uint8Array(512);
  headerOnly.set(signature);
  write16(headerOnly, 0x1a, 3);
  write16(headerOnly, 0x1c, 0xfffe);
  write16(headerOnly, 0x1e, 9);
  write16(headerOnly, 0x20, 6);
  write32(headerOnly, 0x2c, 1);
  write32(headerOnly, 0x4c, 0);
  assert.equal((await decoded(headerOnly)).error, "This .doc file is truncated or corrupted.");

  const badMagic = buildDoc([para("Hi\r")], { corrupt: "magic" });
  assert.equal((await decoded(badMagic)).error, "The WordDocument stream is not a Word 97–2003 document.");
  const badClx = buildDoc([para("Hi\r")], { corrupt: "clx" });
  assert.equal((await decoded(badClx)).error, "The .doc piece table is missing or corrupted.");

  const nameless = buildCfb([{ name: "NotADocument", data: new Uint8Array([1, 2, 3, 4]) }], { mini: true, difat: false });
  assert.equal((await decoded(nameless)).error, "The .doc file has no WordDocument stream.");

  const file = buildDoc([para("Hi\r")]);
  const limited = await decoded(Array.from(file), { maxBytes: file.length - 1 });
  assert.equal(limited.error, "The .doc file is larger than the limit.");
});

test("the tree loads into a document-tree, and the rich-text-editor shows and edits it", async () => {
  const { DocumentTree } = await import("../document-tree/index.js");
  const { RichTextEditor } = await import("../rich-text-editor/index.js");
  const { UiMemory } = await import("../ui-memory/index.js");
  const bytes = buildDoc([para("제목\r", { istd: 1 }), para("본문\r")]);
  const program = createTestProgram([
    { id: "ui", components: [{ key: "ui", type: UiMemory }] },
    { id: "page", components: [{ key: "reader", type: OleDocReader }, { key: "document", type: DocumentTree, props: { listeners: [{ component: "editor" }] } }, { key: "editor", type: RichTextEditor }] },
  ]);
  await program.request({ thing: "page", component: "reader" }, "decodeDoc", { bytes, reply: program.replyTo("doc") });
  await program.request({ thing: "page", component: "document" }, "load", { tree: program.payloads("doc")[0]?.tree });
  await program.request({ thing: "page", component: "editor" }, "setSelection", { anchor: { slot: 1, offset: 2 } });
  await program.request({ thing: "page", component: "editor" }, "insertText", { text: "입니다" });
  await program.request({ thing: "ui", component: "ui" }, "inspect", { id: "page", reply: program.replyTo("shown") });
  const shown = program.payloads("shown")[0]?.element as { nodes: { tag: string }[]; text: string };
  assert.deepEqual(shown.nodes.map((n) => n.tag), ["h1", "p"]);
  assert.equal(shown.text, "제목본문입니다");
  assert.deepEqual(program.errors, []);
});
