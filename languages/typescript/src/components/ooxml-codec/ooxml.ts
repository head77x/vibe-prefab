// SPDX-License-Identifier: Apache-2.0
import { decodeBytes } from "../../framework/bytes.js";
import {
  flowProps,
  mergeRuns,
  normalizeDocument,
  runWith,
  type RichBlock,
  type RichBorders,
  type RichCell,
  type RichDocument,
  type RichHeaderKind,
  type RichImage,
  type RichList,
  type RichListItem,
  type RichMedia,
  type RichPageSetup,
  type RichParagraphProps,
  type RichPart,
  type RichRel,
  type RichRun,
  type RichStory,
  type RichTable,
} from "../rich-text-editor/model.js";
import { cleanZipName, packZip, unpackZip, type ZipFile } from "../zip-codec/zip.js";
import { attr, childElements, escapeAttr, escapeText, findDescendant, firstChild, localName, parseXml, textOf, type XmlElement } from "./xml.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYPES = "http://schemas.openxmlformats.org/package/2006/content-types";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";
const REL_STYLES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles";
const REL_NUMBERING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering";
const REL_HEADER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header";
const REL_FOOTER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer";
const REL_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";

const CT_DOCUMENT = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const CT_STYLES = "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml";
const CT_NUMBERING = "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml";
const CT_HEADER = "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml";
const CT_FOOTER = "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml";

const DECL = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
const ROOT_NS = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"`;
const BORDER_SIDES = ["top", "left", "bottom", "right", "insideH", "insideV"] as const;

const HIGHLIGHTS: Record<string, string> = {
  yellow: "FFFF00",
  green: "00FF00",
  cyan: "00FFFF",
  magenta: "FF00FF",
  blue: "0000FF",
  red: "FF0000",
  darkBlue: "00008B",
  darkCyan: "008B8B",
  darkGreen: "006400",
  darkMagenta: "8B008B",
  darkRed: "8B0000",
  darkYellow: "808000",
  darkGray: "A9A9A9",
  lightGray: "D3D3D3",
  black: "000000",
  white: "FFFFFF",
};

const OWNED = new Set(["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/_rels/document.xml.rels"]);

type ContentTypes = { defaults: Map<string, string>; overrides: Map<string, string> };

type DecodeContext = {
  files: Map<string, Uint8Array>;
  types: ContentTypes;
  consumed: Set<string>;
  media: Record<string, RichMedia>;
  rels: Map<string, RichRel>;
  sourcePart: string;
  styles: Map<string, number>;
  numbering: Map<string, boolean>;
};

const encoder = () => new TextEncoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + 0x8000)));
  return btoa(binary);
}

function decodeXml(bytes: Uint8Array | undefined): string | undefined {
  if (!bytes) return undefined;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  return utf8.charCodeAt(0) === 0xfeff ? utf8.slice(1) : utf8;
}

function integer(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : undefined;
}

function colorFrom(value: string | undefined): string | undefined {
  if (!value || value.toLowerCase() === "auto") return undefined;
  const hex = value.trim();
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return `#${hex.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(hex)) return `#${hex.toLowerCase()}`;
  return undefined;
}

function colorTo(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  const hex = /^#([0-9a-fA-F]{6})$/i.exec(trimmed);
  if (hex?.[1]) return hex[1].toUpperCase();
  const short = /^#([0-9a-fA-F]{3})$/i.exec(trimmed);
  if (short?.[1]) return short[1].split("").map((ch) => `${ch}${ch}`).join("").toUpperCase();
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(trimmed);
  if (!rgb?.[1] || !rgb[2] || !rgb[3]) return undefined;
  const channel = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
  return `${channel(rgb[1])}${channel(rgb[2])}${channel(rgb[3])}`.toUpperCase();
}

function halfPointsToPx(half: number): number {
  return Math.max(1, Math.min(200, Math.round((half / 2) * (96 / 72))));
}

function pxToHalfPoints(px: number): number {
  return Math.max(2, Math.round(px * (72 / 96) * 2));
}

function on(node: XmlElement | undefined): boolean {
  if (!node) return false;
  const value = attr(node, "val");
  if (value === undefined) return true;
  return value !== "0" && value !== "false" && value !== "off" && value !== "none";
}

function headingOf(styleId: string | undefined, styles: Map<string, number>): number | undefined {
  if (!styleId) return undefined;
  const known = styles.get(styleId);
  if (known) return known;
  const compact = /^heading([1-6])$/i.exec(styleId.replace(/\s+/g, ""));
  return compact?.[1] ? Number(compact[1]) : undefined;
}

function parseContentTypes(xml: string | undefined): ContentTypes {
  const types: ContentTypes = { defaults: new Map(), overrides: new Map() };
  if (!xml) return types;
  try {
    const root = parseXml(xml);
    for (const node of childElements(root, "Default")) {
      const extension = attr(node, "Extension")?.toLowerCase();
      const contentType = attr(node, "ContentType");
      if (extension && contentType) types.defaults.set(extension, contentType);
    }
    for (const node of childElements(root, "Override")) {
      const part = attr(node, "PartName");
      const contentType = attr(node, "ContentType");
      if (part && contentType) types.overrides.set(part.startsWith("/") ? part : `/${part}`, contentType);
    }
  } catch {
    return types;
  }
  return types;
}

function contentTypeFor(types: ContentTypes, part: string): string | undefined {
  const override = types.overrides.get(`/${part}`);
  if (override) return override;
  const extension = part.split(".").pop()?.toLowerCase();
  return extension ? types.defaults.get(extension) : undefined;
}

function parseRels(xml: string | undefined): RichRel[] {
  if (!xml) return [];
  try {
    const rels: RichRel[] = [];
    for (const node of childElements(parseXml(xml), "Relationship")) {
      const id = attr(node, "Id");
      const type = attr(node, "Type");
      const target = attr(node, "Target");
      if (!id || !type || !target) continue;
      const rel: RichRel = { id, type, target };
      const mode = attr(node, "TargetMode");
      if (mode) rel.targetMode = mode;
      rels.push(rel);
    }
    return rels;
  } catch {
    return [];
  }
}

function resolvePart(sourcePart: string, target: string): string | null {
  if (/^[a-z]+:/i.test(target)) return null;
  const cleanedAbsolute = target.startsWith("/") ? cleanZipName(target.slice(1)) : null;
  if (target.startsWith("/")) return cleanedAbsolute;
  const base = sourcePart ? sourcePart.split("/").slice(0, -1) : [];
  const parts = [...base];
  for (const segment of target.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return null;
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return cleanZipName(parts.join("/"));
}

function relsPath(part: string): string {
  const bits = part.split("/");
  const file = bits.pop() ?? part;
  return [...bits, "_rels", `${file}.rels`].join("/");
}

function relativeTarget(fromPart: string, toPart: string): string {
  const from = fromPart.split("/").slice(0, -1);
  const to = toPart.split("/");
  let shared = 0;
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1;
  return [...from.slice(shared).map(() => ".."), ...to.slice(shared)].join("/");
}

function parseStyles(xml: string | undefined): Map<string, number> {
  const styles = new Map<string, number>();
  if (!xml) return styles;
  try {
    for (const style of childElements(parseXml(xml), "style")) {
      const id = attr(style, "styleId");
      if (!id) continue;
      const name = firstChild(style, "name");
      const named = name ? /heading\s*([1-6])/i.exec(attr(name, "val") ?? "") : null;
      const outline = firstChild(style, "pPr");
      const level = outline ? integer(attr(firstChild(outline, "outlineLvl") ?? { name: "", attrs: {}, children: [] }, "val")) : undefined;
      if (named?.[1]) styles.set(id, Number(named[1]));
      else if (level !== undefined && level >= 0 && level <= 5) styles.set(id, level + 1);
    }
  } catch {
    return styles;
  }
  return styles;
}

function parseNumbering(xml: string | undefined): Map<string, boolean> {
  const ordered = new Map<string, boolean>();
  if (!xml) return ordered;
  try {
    const root = parseXml(xml);
    const formats = new Map<string, string>();
    for (const abs of childElements(root, "abstractNum")) {
      const id = attr(abs, "abstractNumId");
      if (!id) continue;
      const level = childElements(abs, "lvl").find((node) => (attr(node, "ilvl") ?? "0") === "0") ?? childElements(abs, "lvl")[0];
      const fmt = level ? firstChild(level, "numFmt") : undefined;
      formats.set(id, (fmt && attr(fmt, "val")) || "decimal");
    }
    for (const num of childElements(root, "num")) {
      const numId = attr(num, "numId");
      const abs = firstChild(num, "abstractNumId");
      const absId = abs ? attr(abs, "val") : undefined;
      if (!numId || !absId) continue;
      const fmt = formats.get(absId) ?? "decimal";
      ordered.set(numId, fmt !== "bullet" && fmt !== "none");
    }
  } catch {
    return ordered;
  }
  return ordered;
}

function parseBorders(node: XmlElement | undefined): RichBorders | undefined {
  if (!node) return undefined;
  const borders: RichBorders = {};
  for (const side of BORDER_SIDES) {
    const element = firstChild(node, side);
    if (!element) continue;
    const border: NonNullable<RichBorders[typeof side]> = {};
    const style = attr(element, "val");
    if (style) border.style = style;
    const size = integer(attr(element, "sz"));
    if (size !== undefined) border.size = size;
    const color = colorFrom(attr(element, "color"));
    if (color) border.color = color;
    if (Object.keys(border).length > 0) borders[side] = border;
  }
  return Object.keys(borders).length > 0 ? borders : undefined;
}

function marksFrom(rPr: XmlElement | undefined): RichRun {
  const run: RichRun = { text: "" };
  if (!rPr) return run;
  const fonts = firstChild(rPr, "rFonts");
  const family = fonts ? attr(fonts, "eastAsia") || attr(fonts, "ascii") || attr(fonts, "hAnsi") || attr(fonts, "cs") : undefined;
  if (family) run.fontFamily = family;
  if (on(firstChild(rPr, "b")) || on(firstChild(rPr, "bCs"))) run.bold = true;
  if (on(firstChild(rPr, "i")) || on(firstChild(rPr, "iCs"))) run.italic = true;
  const underline = firstChild(rPr, "u");
  if (underline && attr(underline, "val") !== "none") run.underline = true;
  if (on(firstChild(rPr, "strike")) || on(firstChild(rPr, "dstrike"))) run.strike = true;
  const size = integer(attr(firstChild(rPr, "sz") ?? firstChild(rPr, "szCs") ?? { name: "", attrs: {}, children: [] }, "val"));
  if (size) run.fontSize = halfPointsToPx(size);
  const color = colorFrom(attr(firstChild(rPr, "color") ?? { name: "", attrs: {}, children: [] }, "val"));
  if (color) run.color = color;
  const fill = colorFrom(attr(firstChild(rPr, "shd") ?? { name: "", attrs: {}, children: [] }, "fill"));
  const named = attr(firstChild(rPr, "highlight") ?? { name: "", attrs: {}, children: [] }, "val");
  const highlight = named ? HIGHLIGHTS[named] : undefined;
  if (fill) run.background = fill;
  else if (highlight) run.background = `#${highlight.toLowerCase()}`;
  return run;
}

function imageFrom(drawing: XmlElement, ctx: DecodeContext): RichImage | undefined {
  const blip = findDescendant(drawing, "blip");
  const embed = blip ? attr(blip, "embed") : undefined;
  if (!embed) return undefined;
  const rel = ctx.rels.get(embed);
  if (!rel || rel.targetMode?.toLowerCase() === "external") return undefined;
  const path = resolvePart(ctx.sourcePart, rel.target);
  const bytes = path ? ctx.files.get(path) : undefined;
  if (!path || !bytes) return undefined;
  ctx.consumed.add(path);
  ctx.media[path] = { contentType: contentTypeFor(ctx.types, path) ?? "application/octet-stream", data: bytesToBase64(bytes) };
  const extent = findDescendant(drawing, "extent");
  const image: RichImage = { media: path };
  const width = extent ? integer(attr(extent, "cx")) : undefined;
  const height = extent ? integer(attr(extent, "cy")) : undefined;
  if (width && width > 0) image.width = width;
  if (height && height > 0) image.height = height;
  const docPr = findDescendant(drawing, "docPr");
  const alt = docPr ? attr(docPr, "descr") || attr(docPr, "name") : undefined;
  if (alt) image.alt = alt;
  return image;
}

type Token = { kind: "run"; run: RichRun } | { kind: "page" };

function tokensOf(node: XmlElement, ctx: DecodeContext): Token[] {
  const tokens: Token[] = [];
  const visit = (element: XmlElement) => {
    const name = localName(element.name);
    if (name === "r") {
      const base = marksFrom(firstChild(element, "rPr"));
      let text = "";
      const flush = () => {
        if (!text) return;
        tokens.push({ kind: "run", run: runWith(text, base) });
        text = "";
      };
      for (const child of element.children) {
        if (typeof child === "string") continue;
        const childName = localName(child.name);
        if (childName === "t") text += textOf(child);
        else if (childName === "tab") text += "\t";
        else if (childName === "cr" || (childName === "br" && attr(child, "type") !== "page")) text += "\n";
        else if (childName === "br" && attr(child, "type") === "page") {
          flush();
          tokens.push({ kind: "page" });
        } else if (childName === "drawing" || childName === "pict" || childName === "object") {
          flush();
          const image = imageFrom(child, ctx);
          if (image) tokens.push({ kind: "run", run: runWith("\uFFFC", base, image) });
        }
      }
      flush();
      return;
    }
    if (name === "hyperlink" || name === "ins" || name === "smartTag" || name === "fldSimple") {
      for (const child of childElements(element)) visit(child);
      return;
    }
    if (name === "sdt") {
      const content = firstChild(element, "sdtContent");
      if (content) for (const child of childElements(content)) visit(child);
    }
  };
  for (const child of childElements(node)) visit(child);
  return tokens;
}

type Piece = { runs: RichRun[] } & RichParagraphProps;

function piecesFrom(tokens: Token[], base: RichParagraphProps): Piece[] {
  const pieces: Piece[] = [];
  let runs: RichRun[] = [];
  let breakBefore = !!base.pageBreakBefore;
  const commit = () => {
    const props = flowProps(base, false);
    if (breakBefore) props.pageBreakBefore = true;
    pieces.push({ runs: mergeRuns(runs), ...props });
    runs = [];
    breakBefore = false;
  };
  for (const token of tokens) {
    if (token.kind === "page") {
      if (runs.some((run) => run.text !== "" || run.image)) commit();
      breakBefore = true;
    } else runs.push(token.run);
  }
  commit();
  return pieces.length > 0 ? pieces : [{ runs: [{ text: "" }], ...flowProps(base, false) }];
}

function paragraphProps(p: XmlElement): { props: RichParagraphProps; heading?: number; numId?: string; level?: number; sect?: XmlElement } {
  const pPr = firstChild(p, "pPr");
  const props: RichParagraphProps = {};
  let heading: number | undefined;
  let numId: string | undefined;
  let level: number | undefined;
  let sect: XmlElement | undefined;
  if (!pPr) return { props };
  if (firstChild(pPr, "pageBreakBefore")) props.pageBreakBefore = true;
  const style = firstChild(pPr, "pStyle");
  heading = headingOf(style ? attr(style, "val") : undefined, new Map());
  const spacing = firstChild(pPr, "spacing");
  if (spacing) {
    const before = integer(attr(spacing, "before"));
    const after = integer(attr(spacing, "after"));
    const line = integer(attr(spacing, "line"));
    const rule = attr(spacing, "lineRule");
    if (before !== undefined) props.spaceBefore = before;
    if (after !== undefined) props.spaceAfter = after;
    if (line !== undefined) props.line = line;
    if (rule === "auto" || rule === "exact" || rule === "atLeast") props.lineRule = rule;
  }
  const ind = firstChild(pPr, "ind");
  if (ind) {
    const left = integer(attr(ind, "left") ?? attr(ind, "start"));
    const right = integer(attr(ind, "right") ?? attr(ind, "end"));
    const first = integer(attr(ind, "firstLine"));
    const hanging = integer(attr(ind, "hanging"));
    if (left !== undefined) props.indentLeft = left;
    if (right !== undefined) props.indentRight = right;
    if (first !== undefined) props.indentFirst = first;
    else if (hanging !== undefined) props.indentFirst = -hanging;
  }
  const jc = attr(firstChild(pPr, "jc") ?? { name: "", attrs: {}, children: [] }, "val");
  if (jc === "center") props.align = "center";
  else if (jc === "right" || jc === "end") props.align = "right";
  else if (jc === "both" || jc === "justify") props.align = "justify";
  else if (jc === "left" || jc === "start") props.align = "left";
  const num = firstChild(pPr, "numPr");
  if (num) {
    numId = attr(firstChild(num, "numId") ?? { name: "", attrs: {}, children: [] }, "val");
    level = integer(attr(firstChild(num, "ilvl") ?? { name: "", attrs: {}, children: [] }, "val"));
  }
  sect = firstChild(pPr, "sectPr");
  const outline = integer(attr(firstChild(pPr, "outlineLvl") ?? { name: "", attrs: {}, children: [] }, "val"));
  if (!heading && outline !== undefined && outline >= 0 && outline <= 5) heading = outline + 1;
  return { props, heading, numId, level, sect };
}

function paragraphPieces(p: XmlElement, ctx: DecodeContext): { pieces: Piece[]; heading?: number; numId?: string; level?: number; sect?: XmlElement } {
  const info = paragraphProps(p);
  info.heading = headingOf(attr(firstChild(firstChild(p, "pPr") ?? p, "pStyle") ?? { name: "", attrs: {}, children: [] }, "val"), ctx.styles) ?? info.heading;
  return { pieces: piecesFrom(tokensOf(p, ctx), info.props), heading: info.heading, numId: info.numId, level: info.level, sect: info.sect };
}

function blockElements(node: XmlElement): XmlElement[] {
  const out: XmlElement[] = [];
  for (const child of childElements(node)) {
    const name = localName(child.name);
    if (name === "sdt") {
      const content = firstChild(child, "sdtContent");
      if (content) out.push(...blockElements(content));
      continue;
    }
    out.push(child);
  }
  return out;
}

function parseBlocks(container: XmlElement, ctx: DecodeContext): { blocks: RichBlock[]; sect?: XmlElement } {
  const blocks: RichBlock[] = [];
  let list: RichList | undefined;
  let listId = "";
  let sect: XmlElement | undefined;
  const pushParagraph = (piece: Piece, heading: number | undefined) => {
    list = undefined;
    listId = "";
    if (heading) blocks.push({ type: "heading", level: Math.max(1, Math.min(6, heading)), runs: piece.runs, ...flowProps(piece) });
    else blocks.push({ type: "paragraph", runs: piece.runs, ...flowProps(piece) });
  };
  for (const child of blockElements(container)) {
    const name = localName(child.name);
    if (name === "sectPr") {
      sect = child;
      continue;
    }
    if (name === "tbl") {
      list = undefined;
      listId = "";
      blocks.push(parseTable(child, ctx));
      continue;
    }
    if (name !== "p") continue;
    const parsed = paragraphPieces(child, ctx);
    if (parsed.sect) sect = parsed.sect;
    for (const piece of parsed.pieces) {
      if (parsed.numId) {
        const ordered = ctx.numbering.get(parsed.numId) ?? false;
        if (!list || listId !== parsed.numId) {
          list = { type: "list", ordered, items: [] };
          listId = parsed.numId;
          blocks.push(list);
        }
        const item: RichListItem = { runs: piece.runs, ...flowProps(piece) };
        if (parsed.level && parsed.level > 0) item.level = Math.min(8, parsed.level);
        list.items.push(item);
      } else pushParagraph(piece, parsed.heading);
    }
  }
  return { blocks, sect };
}

function collectParagraphs(node: XmlElement): XmlElement[] {
  const out: XmlElement[] = [];
  for (const child of blockElements(node)) {
    const name = localName(child.name);
    if (name === "p") out.push(child);
    else if (name === "tbl" || name === "tr" || name === "tc") out.push(...collectParagraphs(child));
  }
  return out;
}

function parseCell(tc: XmlElement, ctx: DecodeContext): RichCell {
  const cell: RichCell = { runs: [] };
  const tcPr = firstChild(tc, "tcPr");
  if (tcPr) {
    const span = integer(attr(firstChild(tcPr, "gridSpan") ?? { name: "", attrs: {}, children: [] }, "val"));
    if (span && span > 1) cell.colSpan = span;
    const merge = firstChild(tcPr, "vMerge");
    if (merge) cell.vMerge = attr(merge, "val") === "restart" ? "restart" : "continue";
    const fill = colorFrom(attr(firstChild(tcPr, "shd") ?? { name: "", attrs: {}, children: [] }, "fill"));
    if (fill) cell.shading = fill;
    const borders = parseBorders(firstChild(tcPr, "tcBorders"));
    if (borders) cell.borders = borders;
  }
  const runs: RichRun[] = [];
  collectParagraphs(tc).forEach((paragraph, index) => {
    if (index > 0) runs.push({ text: "\n" });
    for (const piece of paragraphPieces(paragraph, ctx).pieces) runs.push(...piece.runs);
  });
  cell.runs = mergeRuns(runs);
  return cell;
}

function parseTable(tbl: XmlElement, ctx: DecodeContext): RichTable {
  const table: RichTable = { type: "table", rows: [] };
  const tblPr = firstChild(tbl, "tblPr");
  if (tblPr) {
    const borders = parseBorders(firstChild(tblPr, "tblBorders"));
    if (borders) table.borders = borders;
    const widthNode = firstChild(tblPr, "tblW");
    const width = widthNode && (attr(widthNode, "type") ?? "dxa") !== "auto" ? integer(attr(widthNode, "w")) : undefined;
    if (width && width > 0) table.width = width;
  }
  for (const row of childElements(tbl, "tr")) {
    const cells = childElements(row, "tc").map((cell) => parseCell(cell, ctx));
    if (cells.length > 0) table.rows.push({ cells });
  }
  if (table.rows.length === 0) table.rows.push({ cells: [{ runs: [{ text: "" }] }] });
  return table;
}

function parsePage(sect: XmlElement | undefined): RichPageSetup | undefined {
  if (!sect) return undefined;
  const page: RichPageSetup = {};
  const size = firstChild(sect, "pgSz");
  if (size) {
    const width = integer(attr(size, "w"));
    const height = integer(attr(size, "h"));
    const orient = attr(size, "orient");
    if (width) page.width = width;
    if (height) page.height = height;
    if (orient === "portrait" || orient === "landscape") page.orient = orient;
  }
  const margins = firstChild(sect, "pgMar");
  if (margins) {
    const top = integer(attr(margins, "top"));
    const right = integer(attr(margins, "right"));
    const bottom = integer(attr(margins, "bottom"));
    const left = integer(attr(margins, "left"));
    const header = integer(attr(margins, "header"));
    const footer = integer(attr(margins, "footer"));
    if (top !== undefined) page.marginTop = top;
    if (right !== undefined) page.marginRight = right;
    if (bottom !== undefined) page.marginBottom = bottom;
    if (left !== undefined) page.marginLeft = left;
    if (header !== undefined) page.marginHeader = header;
    if (footer !== undefined) page.marginFooter = footer;
  }
  return Object.keys(page).length > 0 ? page : undefined;
}

function withRels(ctx: DecodeContext, part: string, rels: RichRel[]): DecodeContext {
  return { ...ctx, sourcePart: part, rels: new Map(rels.map((rel) => [rel.id, rel])) };
}

function parseStory(part: string, ctx: DecodeContext, kind: string | undefined): RichStory | undefined {
  const bytes = ctx.files.get(part);
  const xml = decodeXml(bytes);
  if (!xml) return undefined;
  ctx.consumed.add(part);
  ctx.consumed.add(relsPath(part));
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch {
    return undefined;
  }
  const storyCtx = withRels(ctx, part, parseRels(decodeXml(ctx.files.get(relsPath(part)))));
  const blocks = parseBlocks(root, storyCtx).blocks;
  const story: RichStory = { blocks: blocks.length > 0 ? blocks : [{ type: "paragraph", runs: [{ text: "" }] }] };
  if (kind === "default" || kind === "first" || kind === "even") story.kind = kind;
  return story;
}

function storiesOf(sect: XmlElement | undefined, tag: "headerReference" | "footerReference", ctx: DecodeContext): RichStory[] {
  if (!sect) return [];
  const stories: RichStory[] = [];
  for (const ref of childElements(sect, tag)) {
    const id = attr(ref, "id");
    const rel = id ? ctx.rels.get(id) : undefined;
    const part = rel && rel.targetMode?.toLowerCase() !== "external" ? resolvePart("word/document.xml", rel.target) : null;
    if (!part) continue;
    const story = parseStory(part, ctx, attr(ref, "type"));
    if (story) stories.push(story);
  }
  return stories;
}

function partPayload(bytes: Uint8Array): { data: string; encoding: "utf8" | "base64" } {
  if (bytes.includes(0)) return { data: bytesToBase64(bytes), encoding: "base64" };
  try {
    return { data: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "utf8" };
  } catch {
    return { data: bytesToBase64(bytes), encoding: "base64" };
  }
}

function keepRel(rel: RichRel, source: string, consumed: Set<string>): boolean {
  if (rel.targetMode?.toLowerCase() === "external") return true;
  const part = resolvePart(source, rel.target);
  if (!part) return true;
  return !consumed.has(part);
}

/** Parse OOXML package files into a rich-text document. */
export function decodeDocx(bytes: Uint8Array, maxBytes: number): { document: RichDocument } | { error: string } {
  const unpacked = unpackZip(bytes, maxBytes);
  if ("error" in unpacked) return unpacked;
  const files = new Map(unpacked.files.map((file) => [file.name, file.data]));
  const documentXml = decodeXml(files.get("word/document.xml"));
  if (!documentXml) return { error: "The package has no word/document.xml." };
  let root: XmlElement;
  try {
    root = parseXml(documentXml);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "word/document.xml could not be parsed." };
  }
  const body = firstChild(root, "body");
  if (!body) return { error: "The document has no body." };
  const types = parseContentTypes(decodeXml(files.get("[Content_Types].xml")));
  const documentRels = parseRels(decodeXml(files.get("word/_rels/document.xml.rels")));
  const ctx: DecodeContext = {
    files,
    types,
    consumed: new Set(OWNED),
    media: {},
    rels: new Map(documentRels.map((rel) => [rel.id, rel])),
    sourcePart: "word/document.xml",
    styles: parseStyles(decodeXml(files.get("word/styles.xml"))),
    numbering: parseNumbering(decodeXml(files.get("word/numbering.xml"))),
  };
  const parsed = parseBlocks(body, ctx);
  const sect = parsed.sect;
  const headers = storiesOf(sect, "headerReference", ctx);
  const footers = storiesOf(sect, "footerReference", ctx);
  const preservedParts: Record<string, RichPart> = {};
  for (const [name, data] of files) {
    if (ctx.consumed.has(name)) continue;
    const payload = partPayload(data);
    const part: RichPart = payload;
    const contentType = contentTypeFor(types, name);
    if (contentType) part.contentType = contentType;
    preservedParts[name] = part;
  }
  const preservedRels = documentRels.filter((rel) => keepRel(rel, "word/document.xml", ctx.consumed));
  const packageRels = parseRels(decodeXml(files.get("_rels/.rels")));
  const preservedPackageRels = packageRels.filter((rel) => rel.type !== OFFICE && keepRel(rel, "", ctx.consumed));
  const blocks = parsed.blocks.length > 0 ? parsed.blocks : [{ type: "paragraph" as const, runs: [{ text: "" }] }];
  const document: RichDocument = { blocks };
  if (headers.length > 0) document.headers = headers;
  if (footers.length > 0) document.footers = footers;
  const page = parsePage(sect);
  if (page) document.page = page;
  if (Object.keys(ctx.media).length > 0) document.media = ctx.media;
  if (Object.keys(preservedParts).length > 0) document.preservedParts = preservedParts;
  if (preservedRels.length > 0) document.preservedRels = preservedRels;
  if (preservedPackageRels.length > 0) document.preservedPackageRels = preservedPackageRels;
  const normalized = normalizeDocument(document);
  if (!normalized) return { error: "The document could not be read as a rich-text snapshot." };
  return { document: normalized };
}

const xmlBytes = (xml: string) => encoder().encode(xml);

function rPr(run: RichRun): string {
  const parts: string[] = [];
  if (run.fontFamily) {
    const family = escapeAttr(run.fontFamily);
    parts.push(`<w:rFonts w:ascii="${family}" w:hAnsi="${family}" w:cs="${family}" w:eastAsia="${family}"/>`);
  }
  if (run.bold) parts.push("<w:b/><w:bCs/>");
  if (run.italic) parts.push("<w:i/><w:iCs/>");
  if (run.underline) parts.push(`<w:u w:val="single"/>`);
  if (run.strike) parts.push("<w:strike/>");
  if (run.fontSize) {
    const half = pxToHalfPoints(run.fontSize);
    parts.push(`<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`);
  }
  const color = colorTo(run.color);
  if (color) parts.push(`<w:color w:val="${color}"/>`);
  const fill = colorTo(run.background);
  if (fill) {
    const highlight = Object.entries(HIGHLIGHTS).find(([, hex]) => hex === fill)?.[0];
    if (highlight) parts.push(`<w:highlight w:val="${highlight}"/>`);
    parts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`);
  }
  return parts.length > 0 ? `<w:rPr>${parts.join("")}</w:rPr>` : "";
}

function textRuns(text: string, props: string): string {
  let xml = "";
  for (const part of text.split(/(\n|\t)/)) {
    if (!part) continue;
    if (part === "\n") xml += `<w:r>${props}<w:br/></w:r>`;
    else if (part === "\t") xml += `<w:r>${props}<w:tab/></w:r>`;
    else xml += `<w:r>${props}<w:t xml:space="preserve">${escapeText(part)}</w:t></w:r>`;
  }
  return xml;
}

type ImageUse = { id: string; key: string };

type Writer = {
  ids: () => string;
  paths: Map<string, string>;
  images: ImageUse[];
  numbers: { numId: number; ordered: boolean }[];
  nextNum: number;
};

function imageXml(image: RichImage, writer: Writer): string {
  const path = writer.paths.get(image.media);
  if (!path) return "";
  let use = writer.images.find((item) => item.key === image.media);
  if (!use) {
    use = { id: writer.ids(), key: image.media };
    writer.images.push(use);
  }
  const cx = image.width && image.width > 0 ? Math.round(image.width) : 914400;
  const cy = image.height && image.height > 0 ? Math.round(image.height) : 914400;
  const alt = escapeAttr(image.alt || "Picture");
  const id = writer.images.length;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="${alt}" descr="${alt}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${alt}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${use.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function runsXml(runs: RichRun[], writer: Writer): string {
  let xml = "";
  for (const run of runs) {
    const props = rPr(run);
    const visible = run.image ? run.text.replaceAll("\uFFFC", "") : run.text;
    if (visible) xml += textRuns(visible, props);
    if (run.image) xml += imageXml(run.image, writer);
  }
  return xml || "<w:r><w:t></w:t></w:r>";
}

function pPr(props: RichParagraphProps, extra: string): string {
  const parts: string[] = [];
  if (extra) parts.push(extra);
  if (props.pageBreakBefore) parts.push("<w:pageBreakBefore/>");
  const spacing: string[] = [];
  if (props.spaceBefore !== undefined) spacing.push(`w:before="${props.spaceBefore}"`);
  if (props.spaceAfter !== undefined) spacing.push(`w:after="${props.spaceAfter}"`);
  if (props.line !== undefined) spacing.push(`w:line="${props.line}"`);
  if (props.lineRule) spacing.push(`w:lineRule="${props.lineRule}"`);
  if (spacing.length > 0) parts.push(`<w:spacing ${spacing.join(" ")}/>`);
  const ind: string[] = [];
  if (props.indentLeft !== undefined) ind.push(`w:left="${props.indentLeft}"`);
  if (props.indentRight !== undefined) ind.push(`w:right="${props.indentRight}"`);
  if (props.indentFirst !== undefined) ind.push(props.indentFirst >= 0 ? `w:firstLine="${props.indentFirst}"` : `w:hanging="${-props.indentFirst}"`);
  if (ind.length > 0) parts.push(`<w:ind ${ind.join(" ")}/>`);
  if (props.align) parts.push(`<w:jc w:val="${props.align === "justify" ? "both" : props.align}"/>`);
  return parts.length > 0 ? `<w:pPr>${parts.join("")}</w:pPr>` : "";
}

function paragraphXml(runs: RichRun[], props: RichParagraphProps, extra: string, writer: Writer): string {
  return `<w:p>${pPr(props, extra)}${runsXml(runs, writer)}</w:p>`;
}

function splitLines(runs: RichRun[]): RichRun[][] {
  const lines: RichRun[][] = [[]];
  const push = (run: RichRun) => {
    const line = lines[lines.length - 1];
    if (line && (run.text || run.image)) line.push(run);
  };
  for (const run of runs) {
    const parts = run.text.split("\n");
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      const image = index === 0 ? run.image : undefined;
      const text = image ? part.replaceAll("\uFFFC", "") || (part.includes("\uFFFC") ? "\uFFFC" : part) : part;
      if (text || image) push(runWith(image && !text ? "\uFFFC" : text, run, image));
    });
  }
  return lines;
}

function bordersXml(tag: string, borders: RichBorders | undefined): string {
  if (!borders) return "";
  const sides = BORDER_SIDES.map((side) => {
    const border = borders[side];
    if (!border) return "";
    const style = escapeAttr(border.style || "single");
    const size = border.size ?? 4;
    const color = colorTo(border.color) ?? "000000";
    return `<w:${side} w:val="${style}" w:sz="${size}" w:space="0" w:color="${color}"/>`;
  }).join("");
  return sides ? `<${tag}>${sides}</${tag}>` : "";
}

function columnCount(table: RichTable): number {
  return Math.max(1, ...table.rows.map((row) => row.cells.reduce((sum, cell) => sum + (cell.colSpan && cell.colSpan > 1 ? cell.colSpan : 1), 0)));
}

function tableXml(table: RichTable, writer: Writer): string {
  const columns = columnCount(table);
  const width = table.width && table.width > 0 ? Math.round(table.width) : columns * 2400;
  const columnWidth = Math.max(1, Math.round(width / columns));
  const grid = Array.from({ length: columns }, () => `<w:gridCol w:w="${columnWidth}"/>`).join("");
  const rows = table.rows
    .map((row) => {
      const cells = row.cells
        .map((cell) => {
          const span = cell.colSpan && cell.colSpan > 1 ? Math.floor(cell.colSpan) : 1;
          const props = [`<w:tcW w:w="${columnWidth * span}" w:type="dxa"/>`];
          if (span > 1) props.push(`<w:gridSpan w:val="${span}"/>`);
          if (cell.vMerge === "restart") props.push(`<w:vMerge w:val="restart"/>`);
          else if (cell.vMerge === "continue") props.push(`<w:vMerge w:val="continue"/>`);
          const fill = colorTo(cell.shading);
          if (fill) props.push(`<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`);
          const borders = bordersXml("w:tcBorders", cell.borders);
          if (borders) props.push(borders);
          const lines = splitLines(cell.runs);
          const paragraphs = (lines.length > 0 ? lines : [[]]).map((line) => paragraphXml(line, {}, "", writer)).join("");
          return `<w:tc><w:tcPr>${props.join("")}</w:tcPr>${paragraphs}</w:tc>`;
        })
        .join("");
      return `<w:tr>${cells}</w:tr>`;
    })
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/>${bordersXml("w:tblBorders", table.borders)}</w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`;
}

function blocksXml(blocks: RichBlock[], writer: Writer): string {
  let xml = "";
  for (const block of blocks) {
    if (block.type === "paragraph") xml += paragraphXml(block.runs, block, "", writer);
    else if (block.type === "heading") xml += paragraphXml(block.runs, block, `<w:pStyle w:val="Heading${Math.max(1, Math.min(6, block.level))}"/>`, writer);
    else if (block.type === "list") {
      const numId = writer.nextNum++;
      writer.numbers.push({ numId, ordered: block.ordered });
      for (const item of block.items) xml += paragraphXml(item.runs, item, `<w:numPr><w:ilvl w:val="${item.level ?? 0}"/><w:numId w:val="${numId}"/></w:numPr>`, writer);
    } else xml += tableXml(block, writer);
  }
  return xml;
}

function stylesXml(): string {
  const headings = [1, 2, 3, 4, 5, 6]
    .map((level) => {
      const size = 32 - (level - 1) * 2;
      return `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="${level}"/><w:qFormat/><w:pPr><w:outlineLvl w:val="${level - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
    })
    .join("");
  return `${DECL}<w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${headings}</w:styles>`;
}

function numberingXml(entries: { numId: number; ordered: boolean }[]): string {
  const bullet = `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`;
  const decimal = `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`;
  const nums = entries.map((entry) => `<w:num w:numId="${entry.numId}"><w:abstractNumId w:val="${entry.ordered ? 1 : 0}"/></w:num>`).join("");
  return `${DECL}<w:numbering xmlns:w="${W}">${bullet}${decimal}${nums}</w:numbering>`;
}

function relsXml(rels: RichRel[]): string {
  const body = rels
    .map((rel) => {
      const mode = rel.targetMode ? ` TargetMode="${escapeAttr(rel.targetMode)}"` : "";
      return `<Relationship Id="${escapeAttr(rel.id)}" Type="${escapeAttr(rel.type)}" Target="${escapeAttr(rel.target)}"${mode}/>`;
    })
    .join("");
  return `${DECL}<Relationships xmlns="${PKG_REL}">${body}</Relationships>`;
}

function contentTypesXml(overrides: { part: string; type: string }[]): string {
  const defaults = [
    ["rels", "application/vnd.openxmlformats-package.relationships+xml"],
    ["xml", "application/xml"],
    ["png", "image/png"],
    ["jpg", "image/jpeg"],
    ["jpeg", "image/jpeg"],
    ["gif", "image/gif"],
  ]
    .map(([extension, type]) => `<Default Extension="${extension}" ContentType="${type}"/>`)
    .join("");
  const parts = overrides.map((item) => `<Override PartName="/${escapeAttr(item.part)}" ContentType="${escapeAttr(item.type)}"/>`).join("");
  return `${DECL}<Types xmlns="${TYPES}">${defaults}${parts}</Types>`;
}

function idFactory(used: Set<string>): () => string {
  let n = 1;
  return () => {
    let id = `rId${n++}`;
    while (used.has(id)) id = `rId${n++}`;
    used.add(id);
    return id;
  };
}

function extensionFor(contentType: string): string {
  if (contentType === "image/jpeg") return "jpg";
  if (contentType === "image/gif") return "gif";
  if (contentType === "image/bmp") return "bmp";
  if (contentType === "image/tiff") return "tif";
  if (contentType === "image/svg+xml") return "svg";
  return "png";
}

function mediaPaths(media: Record<string, RichMedia> | undefined): Map<string, string> | { error: string } {
  const paths = new Map<string, string>();
  const used = new Set<string>();
  let index = 1;
  for (const [key, file] of Object.entries(media ?? {})) {
    let path = cleanZipName(key);
    if (!path || !path.startsWith("word/media/") || used.has(path)) {
      do {
        path = `word/media/image${index}.${extensionFor(file.contentType)}`;
        index += 1;
      } while (used.has(path));
    }
    used.add(path);
    paths.set(key, path);
  }
  return paths;
}

function storyFile(tag: "hdr" | "ftr", blocks: RichBlock[], writer: Writer): string {
  return `${DECL}<w:${tag} ${ROOT_NS}>${blocksXml(blocks, writer) || "<w:p><w:r><w:t></w:t></w:r></w:p>"}</w:${tag}>`;
}

function sectXml(page: RichPageSetup | undefined, headers: { id: string; kind: RichHeaderKind }[], footers: { id: string; kind: RichHeaderKind }[]): string {
  const setup = page ?? {};
  const refs = [...headers.map((item) => `<w:headerReference w:type="${item.kind}" r:id="${item.id}"/>`), ...footers.map((item) => `<w:footerReference w:type="${item.kind}" r:id="${item.id}"/>`)].join("");
  const orient = setup.orient ? ` w:orient="${setup.orient}"` : "";
  return `<w:sectPr>${refs}<w:pgSz w:w="${setup.width ?? 12240}" w:h="${setup.height ?? 15840}"${orient}/><w:pgMar w:top="${setup.marginTop ?? 1440}" w:right="${setup.marginRight ?? 1440}" w:bottom="${setup.marginBottom ?? 1440}" w:left="${setup.marginLeft ?? 1440}" w:header="${setup.marginHeader ?? 720}" w:footer="${setup.marginFooter ?? 720}" w:gutter="0"/></w:sectPr>`;
}

function missingImage(blocks: RichBlock[] | undefined, media: RichDocument["media"]): string | undefined {
  if (!blocks) return undefined;
  const fromRuns = (runs: RichRun[]) => runs.find((run) => run.image && !media?.[run.image.media])?.image?.media;
  for (const block of blocks) {
    if (block.type === "paragraph" || block.type === "heading") {
      const missing = fromRuns(block.runs);
      if (missing) return missing;
    } else if (block.type === "list") {
      for (const item of block.items) {
        const missing = fromRuns(item.runs);
        if (missing) return missing;
      }
    } else {
      for (const row of block.rows) {
        for (const cell of row.cells) {
          const missing = fromRuns(cell.runs);
          if (missing) return missing;
        }
      }
    }
  }
  return undefined;
}

function partBytes(part: RichPart): Uint8Array | null {
  if (part.encoding === "base64") return decodeBytes(part.data);
  return encoder().encode(part.data);
}

/** Serialize a rich-text document to an OOXML .docx package. */
export function encodeDocx(document: RichDocument, maxBytes: number): { bytes: Uint8Array } | { error: string } {
  const normalized = normalizeDocument(document);
  if (!normalized) return { error: "The document is not a rich-text snapshot." };
  const paths = mediaPaths(normalized.media);
  if ("error" in paths) return paths;
  for (const [key, file] of Object.entries(normalized.media ?? {})) {
    if (!decodeBytes(file.data)) return { error: `The image "${key}" needs base64 bytes.` };
  }
  const missing = missingImage(normalized.blocks, normalized.media) ?? missingImage(normalized.headers?.flatMap((story) => story.blocks), normalized.media) ?? missingImage(normalized.footers?.flatMap((story) => story.blocks), normalized.media);
  if (missing) return { error: `The image "${missing}" is not in the document media.` };
  const usedIds = new Set((normalized.preservedRels ?? []).map((rel) => rel.id));
  const ids = idFactory(usedIds);
  const files = new Map<string, Uint8Array>();
  const writer: Writer = { ids, paths, images: [], numbers: [], nextNum: 1 };
  const body = blocksXml(normalized.blocks, writer);
  const bodyImages = writer.images;
  const headerFiles: { part: string; rels: RichRel[] }[] = [];
  const headerRefs: { id: string; kind: RichHeaderKind }[] = [];
  const footerFiles: { part: string; rels: RichRel[] }[] = [];
  const footerRefs: { id: string; kind: RichHeaderKind }[] = [];
  const writeStory = (stories: RichStory[] | undefined, tag: "hdr" | "ftr", prefix: string, into: { part: string; rels: RichRel[] }[], refs: { id: string; kind: RichHeaderKind }[]) => {
    stories?.forEach((story, index) => {
      const part = `word/${prefix}${index + 1}.xml`;
      writer.images = [];
      const storyIds = idFactory(new Set());
      const previous = writer.ids;
      writer.ids = storyIds;
      const xml = storyFile(tag, story.blocks, writer);
      const rels = writer.images.map((image) => ({ id: image.id, type: REL_IMAGE, target: relativeTarget(part, paths.get(image.key) ?? image.key) }));
      writer.ids = previous;
      writer.images = bodyImages;
      into.push({ part, rels });
      refs.push({ id: ids(), kind: story.kind ?? "default" });
      files.set(part, xmlBytes(xml));
      if (rels.length > 0) files.set(relsPath(part), xmlBytes(relsXml(rels)));
    });
  };
  writeStory(normalized.headers, "hdr", "header", headerFiles, headerRefs);
  writeStory(normalized.footers, "ftr", "footer", footerFiles, footerRefs);
  const documentXml = `${DECL}<w:document ${ROOT_NS}><w:body>${body}${sectXml(normalized.page, headerRefs, footerRefs)}</w:body></w:document>`;
  files.set("word/document.xml", xmlBytes(documentXml));
  files.set("word/styles.xml", xmlBytes(stylesXml()));
  if (writer.numbers.length > 0) files.set("word/numbering.xml", xmlBytes(numberingXml(writer.numbers)));
  for (const [key, file] of Object.entries(normalized.media ?? {})) {
    const path = paths.get(key);
    const data = decodeBytes(file.data);
    if (!path || !data) return { error: `The image "${key}" needs base64 bytes.` };
    files.set(path, data);
  }
  const rels: RichRel[] = [{ id: ids(), type: REL_STYLES, target: "styles.xml" }];
  if (writer.numbers.length > 0) rels.push({ id: ids(), type: REL_NUMBERING, target: "numbering.xml" });
  headerRefs.forEach((ref, index) => rels.push({ id: ref.id, type: REL_HEADER, target: `header${index + 1}.xml` }));
  footerRefs.forEach((ref, index) => rels.push({ id: ref.id, type: REL_FOOTER, target: `footer${index + 1}.xml` }));
  for (const image of bodyImages) {
    const path = paths.get(image.key);
    if (path) rels.push({ id: image.id, type: REL_IMAGE, target: relativeTarget("word/document.xml", path) });
  }
  for (const rel of normalized.preservedRels ?? []) rels.push(rel);
  files.set("word/_rels/document.xml.rels", xmlBytes(relsXml(rels)));
  const packageIds = idFactory(new Set((normalized.preservedPackageRels ?? []).map((rel) => rel.id)));
  const packageRels: RichRel[] = [{ id: packageIds(), type: OFFICE, target: "word/document.xml" }];
  for (const rel of normalized.preservedPackageRels ?? []) {
    if (rel.type === OFFICE || resolvePart("", rel.target) === "word/document.xml") continue;
    packageRels.push(rel);
  }
  files.set("_rels/.rels", xmlBytes(relsXml(packageRels)));
  const overrides = [
    { part: "word/document.xml", type: CT_DOCUMENT },
    { part: "word/styles.xml", type: CT_STYLES },
    ...(writer.numbers.length > 0 ? [{ part: "word/numbering.xml", type: CT_NUMBERING }] : []),
    ...headerFiles.map((file) => ({ part: file.part, type: CT_HEADER })),
    ...footerFiles.map((file) => ({ part: file.part, type: CT_FOOTER })),
  ];
  for (const [key, part] of Object.entries(normalized.preservedParts ?? {})) {
    const name = cleanZipName(key);
    if (!name) return { error: `The preserved part "${key}" is not a safe path.` };
    if (files.has(name)) return { error: `The preserved part "${name}" is written by the codec.` };
    const data = partBytes(part);
    if (!data) return { error: `The preserved part "${name}" needs bytes.` };
    files.set(name, data);
    if (part.contentType) overrides.push({ part: name, type: part.contentType });
  }
  files.set("[Content_Types].xml", xmlBytes(contentTypesXml(overrides)));
  const packed = packZip([...files].map(([name, data]) => ({ name, data }) satisfies ZipFile));
  if (packed.length > maxBytes) return { error: `The document is larger than ${maxBytes} bytes.` };
  return { bytes: packed };
}
