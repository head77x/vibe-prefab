// SPDX-License-Identifier: Apache-2.0
import type { NewNode, TreeNode } from "../document-tree/index.js";
import { OFFICE_DOCUMENT, type OoxmlPackage, type OoxmlPart, type OoxmlRel } from "../ooxml-package/package.js";
import { attr, childElements, decodeXmlBytes, escapeAttr, escapeText, findDescendant, firstChild, localName, parseXml, textOf, type XmlElement } from "../xml-codec/xml.js";

/**
 * WordprocessingML (the main part of a .docx) to the rich-text tree that document-tree holds, and back.
 *
 *   doc { page?, media? }                         page in twips; media: part name → { contentType, data (base64) }
 *     block { style: paragraph | heading | bullet | number, level?, listLevel?, align?, spaceBefore?, spaceAfter?,
 *             line?, lineRule?, indentLeft?, indentRight?, indentFirst?, pageBreakBefore? }  → run | image …
 *     table { borders?, width? } → row → cell { colSpan?, vMerge?, shading?, borders? } → run | image …
 *     header | footer { kind: default | first | even } → block | table …
 *   run { text, bold?, italic?, underline?, strike?, color?, background?, fontFamily?, fontSize? (px) }
 *   image { media, width?, height? (EMU), alt? }
 */

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const REL_STYLES = `${REL}styles`;
const REL_NUMBERING = `${REL}numbering`;
const REL_HEADER = `${REL}header`;
const REL_FOOTER = `${REL}footer`;
const REL_IMAGE = `${REL}image`;
const CT = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
const CT_DOCUMENT = `${CT}document.main+xml`;
const CT_STYLES = `${CT}styles+xml`;
const CT_NUMBERING = `${CT}numbering+xml`;
const CT_HEADER = `${CT}header+xml`;
const CT_FOOTER = `${CT}footer+xml`;
const DECL = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
const ROOT_NS = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"`;
const BORDER_SIDES = ["top", "left", "bottom", "right", "insideH", "insideV"] as const;
const FLOW_KEYS = ["align", "spaceBefore", "spaceAfter", "line", "lineRule", "indentLeft", "indentRight", "indentFirst", "pageBreakBefore"] as const;
/** Relationship types whose parts this codec writes itself; their old parts are dropped on encode. */
const OWNED = new Set([REL_STYLES, REL_NUMBERING, REL_HEADER, REL_FOOTER, REL_IMAGE]);
const NONE: XmlElement = { name: "", attrs: {}, children: [] };

const HIGHLIGHTS: Record<string, string> = {
  yellow: "FFFF00", green: "00FF00", cyan: "00FFFF", magenta: "FF00FF", blue: "0000FF", red: "FF0000", darkBlue: "00008B", darkCyan: "008B8B",
  darkGreen: "006400", darkMagenta: "8B008B", darkRed: "8B0000", darkYellow: "808000", darkGray: "A9A9A9", lightGray: "D3D3D3", black: "000000", white: "FFFFFF",
};

type Props = Record<string, unknown>;
type Borders = Partial<Record<(typeof BORDER_SIDES)[number], { style?: string; size?: number; color?: string }>>;

// ---------- small helpers ----------

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + 0x8000)));
  return btoa(binary);
}

function fromBase64(data: unknown): Uint8Array | null {
  if (typeof data !== "string") return null;
  try {
    const binary = atob(data.replace(/\s+/g, ""));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const integer = (value: string | undefined): number | undefined => {
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : undefined;
};
const num = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : undefined);
const valOf = (node: XmlElement | undefined, name = "val") => attr(node ?? NONE, name);

function colorFrom(value: string | undefined): string | undefined {
  if (!value || value.toLowerCase() === "auto") return undefined;
  return /^[0-9a-fA-F]{6}$|^[0-9a-fA-F]{3}$/.test(value.trim()) ? `#${value.trim().toLowerCase()}` : undefined;
}

function colorTo(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  const hex = /^#?([0-9a-fA-F]{6})$/.exec(v);
  if (hex?.[1]) return hex[1].toUpperCase();
  const short = /^#?([0-9a-fA-F]{3})$/.exec(v);
  if (short?.[1]) return short[1].split("").map((c) => `${c}${c}`).join("").toUpperCase();
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(v);
  if (!rgb?.[1] || !rgb[2] || !rgb[3]) return undefined;
  return [rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

const halfPointsToPx = (half: number) => Math.max(1, Math.min(200, Math.round((half / 2) * (96 / 72))));
const pxToHalfPoints = (px: number) => Math.max(2, Math.round(px * (72 / 96) * 2));

function on(node: XmlElement | undefined): boolean {
  if (!node) return false;
  const value = attr(node, "val");
  return value === undefined || !["0", "false", "off", "none"].includes(value);
}

// ---------- reading ----------

type Reader = {
  pkg: OoxmlPackage;
  source: string;
  styles: Map<string, number>;
  numbering: Map<string, boolean>;
  media: Record<string, { contentType: string; data: string }>;
};

const xmlOf = (part: OoxmlPart | undefined): XmlElement | null => {
  if (!part) return null;
  try {
    return parseXml(decodeXmlBytes(part.data));
  } catch {
    return null;
  }
};
const relsOf = (pkg: OoxmlPackage, source: string) => pkg.rels[source] ?? [];
const relById = (r: Reader, id: string | undefined) => (id ? relsOf(r.pkg, r.source).find((rel) => rel.id === id && !rel.external) : undefined);
const relByType = (pkg: OoxmlPackage, source: string, type: string) => relsOf(pkg, source).find((rel) => rel.type === type && !rel.external);

function parseStyles(root: XmlElement | null): Map<string, number> {
  const styles = new Map<string, number>();
  for (const style of root ? childElements(root, "style") : []) {
    const id = attr(style, "styleId");
    if (!id) continue;
    const named = /heading\s*([1-6])/i.exec(valOf(firstChild(style, "name")) ?? "");
    const outline = integer(valOf(firstChild(firstChild(style, "pPr") ?? NONE, "outlineLvl")));
    if (named?.[1]) styles.set(id, Number(named[1]));
    else if (outline !== undefined && outline >= 0 && outline <= 5) styles.set(id, outline + 1);
  }
  return styles;
}

function parseNumbering(root: XmlElement | null): Map<string, boolean> {
  const ordered = new Map<string, boolean>();
  if (!root) return ordered;
  const formats = new Map<string, string>();
  for (const abs of childElements(root, "abstractNum")) {
    const id = attr(abs, "abstractNumId");
    const levels = childElements(abs, "lvl");
    const level = levels.find((l) => (attr(l, "ilvl") ?? "0") === "0") ?? levels[0];
    if (id) formats.set(id, valOf(firstChild(level ?? NONE, "numFmt")) || "decimal");
  }
  for (const n of childElements(root, "num")) {
    const id = attr(n, "numId");
    const abs = valOf(firstChild(n, "abstractNumId"));
    if (id && abs) ordered.set(id, !["bullet", "none"].includes(formats.get(abs) ?? "decimal"));
  }
  return ordered;
}

function bordersFrom(node: XmlElement | undefined): Borders | undefined {
  if (!node) return undefined;
  const borders: Borders = {};
  for (const side of BORDER_SIDES) {
    const e = firstChild(node, side);
    if (!e) continue;
    const b: { style?: string; size?: number; color?: string } = {};
    const style = attr(e, "val");
    const size = integer(attr(e, "sz"));
    const color = colorFrom(attr(e, "color"));
    if (style) b.style = style;
    if (size !== undefined) b.size = size;
    if (color) b.color = color;
    if (Object.keys(b).length > 0) borders[side] = b;
  }
  return Object.keys(borders).length > 0 ? borders : undefined;
}

function marksFrom(rPr: XmlElement | undefined): Props {
  const m: Props = {};
  if (!rPr) return m;
  const fonts = firstChild(rPr, "rFonts");
  const family = fonts ? attr(fonts, "eastAsia") || attr(fonts, "ascii") || attr(fonts, "hAnsi") || attr(fonts, "cs") : undefined;
  if (family) m.fontFamily = family;
  if (on(firstChild(rPr, "b")) || on(firstChild(rPr, "bCs"))) m.bold = true;
  if (on(firstChild(rPr, "i")) || on(firstChild(rPr, "iCs"))) m.italic = true;
  const u = firstChild(rPr, "u");
  if (u && attr(u, "val") !== "none") m.underline = true;
  if (on(firstChild(rPr, "strike")) || on(firstChild(rPr, "dstrike"))) m.strike = true;
  const size = integer(valOf(firstChild(rPr, "sz") ?? firstChild(rPr, "szCs")));
  if (size) m.fontSize = halfPointsToPx(size);
  const color = colorFrom(valOf(firstChild(rPr, "color")));
  if (color) m.color = color;
  const fill = colorFrom(valOf(firstChild(rPr, "shd"), "fill"));
  const highlight = HIGHLIGHTS[valOf(firstChild(rPr, "highlight")) ?? ""];
  if (fill) m.background = fill;
  else if (highlight) m.background = `#${highlight.toLowerCase()}`;
  return m;
}

function imageFrom(drawing: XmlElement, r: Reader): NewNode | undefined {
  const blip = findDescendant(drawing, "blip");
  const rel = relById(r, blip ? attr(blip, "embed") : undefined);
  const part = rel ? r.pkg.parts[rel.target] : undefined;
  if (!rel || !part) return undefined;
  r.media[rel.target] = { contentType: part.contentType, data: base64(part.data) };
  const props: Props = { media: rel.target };
  const extent = findDescendant(drawing, "extent");
  const cx = extent ? integer(attr(extent, "cx")) : undefined;
  const cy = extent ? integer(attr(extent, "cy")) : undefined;
  if (cx && cx > 0) props.width = cx;
  if (cy && cy > 0) props.height = cy;
  const docPr = findDescendant(drawing, "docPr");
  const alt = docPr ? attr(docPr, "descr") || attr(docPr, "name") : undefined;
  if (alt) props.alt = alt;
  return { type: "image", props };
}

/** Run and image nodes, with adjacent runs of the same marks joined. A page break splits the paragraph. */
type Token = NewNode | "page";

function pushRun(out: Token[], text: string, marks: Props): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last !== "page" && last.type === "run") {
    const { text: had, ...lastMarks } = last.props as Props;
    if (JSON.stringify(lastMarks) === JSON.stringify(marks)) {
      (last.props as Props).text = `${had as string}${text}`;
      return;
    }
  }
  out.push({ type: "run", props: { ...marks, text } });
}

function tokensOf(node: XmlElement, r: Reader): Token[] {
  const out: Token[] = [];
  const visit = (e: XmlElement) => {
    const name = localName(e.name);
    if (name === "r") {
      const marks = marksFrom(firstChild(e, "rPr"));
      for (const child of childElements(e)) {
        const c = localName(child.name);
        if (c === "t") pushRun(out, textOf(child), marks);
        else if (c === "tab") pushRun(out, "\t", marks);
        else if (c === "cr" || (c === "br" && attr(child, "type") !== "page")) pushRun(out, "\n", marks);
        else if (c === "br") out.push("page");
        else if (c === "drawing" || c === "pict" || c === "object") {
          const image = imageFrom(child, r);
          if (image) out.push(image);
        }
      }
    } else if (["hyperlink", "ins", "smartTag", "fldSimple"].includes(name)) for (const child of childElements(e)) visit(child);
    else if (name === "sdt") for (const child of childElements(firstChild(e, "sdtContent") ?? NONE)) visit(child);
  };
  for (const child of childElements(node)) visit(child);
  return out;
}

function flowFrom(pPr: XmlElement | undefined): Props {
  const p: Props = {};
  if (!pPr) return p;
  if (firstChild(pPr, "pageBreakBefore")) p.pageBreakBefore = true;
  const spacing = firstChild(pPr, "spacing");
  if (spacing) {
    const [before, after, line] = [integer(attr(spacing, "before")), integer(attr(spacing, "after")), integer(attr(spacing, "line"))];
    const rule = attr(spacing, "lineRule");
    if (before !== undefined) p.spaceBefore = before;
    if (after !== undefined) p.spaceAfter = after;
    if (line !== undefined) p.line = line;
    if (rule === "auto" || rule === "exact" || rule === "atLeast") p.lineRule = rule;
  }
  const ind = firstChild(pPr, "ind");
  if (ind) {
    const left = integer(attr(ind, "left") ?? attr(ind, "start"));
    const right = integer(attr(ind, "right") ?? attr(ind, "end"));
    const first = integer(attr(ind, "firstLine"));
    const hanging = integer(attr(ind, "hanging"));
    if (left !== undefined) p.indentLeft = left;
    if (right !== undefined) p.indentRight = right;
    if (first !== undefined) p.indentFirst = first;
    else if (hanging !== undefined) p.indentFirst = -hanging;
  }
  const jc = valOf(firstChild(pPr, "jc"));
  const align = jc === "center" ? "center" : jc === "right" || jc === "end" ? "right" : jc === "both" || jc === "justify" ? "justify" : jc === "left" || jc === "start" ? "left" : undefined;
  if (align) p.align = align;
  return p;
}

/** A paragraph as one or more blocks (a page break inside it starts a new block with pageBreakBefore). */
function paragraphBlocks(p: XmlElement, r: Reader): { blocks: NewNode[]; sect?: XmlElement } {
  const pPr = firstChild(p, "pPr");
  const flow = flowFrom(pPr);
  const styleId = valOf(firstChild(pPr ?? NONE, "pStyle"));
  const outline = integer(valOf(firstChild(pPr ?? NONE, "outlineLvl")));
  const compact = /^heading([1-6])$/i.exec((styleId ?? "").replace(/\s+/g, ""));
  const heading = (styleId ? r.styles.get(styleId) : undefined) ?? (compact?.[1] ? Number(compact[1]) : undefined) ?? (outline !== undefined && outline >= 0 && outline <= 5 ? outline + 1 : undefined);
  const numPr = firstChild(pPr ?? NONE, "numPr");
  const numId = valOf(firstChild(numPr ?? NONE, "numId"));
  const ilvl = integer(valOf(firstChild(numPr ?? NONE, "ilvl")));
  const style: Props = numId && numId !== "0"
    ? { style: (r.numbering.get(numId) ?? false) ? "number" : "bullet", ...(ilvl && ilvl > 0 ? { listLevel: Math.min(8, ilvl) } : {}) }
    : heading ? { style: "heading", level: Math.max(1, Math.min(6, heading)) } : { style: "paragraph" };
  const blocks: NewNode[] = [];
  let children: NewNode[] = [];
  let breakBefore = !!flow.pageBreakBefore;
  const { pageBreakBefore: _b, ...layout } = flow;
  const commit = () => {
    blocks.push({ type: "block", props: { ...style, ...layout, ...(breakBefore ? { pageBreakBefore: true } : {}) }, children });
    children = [];
    breakBefore = false;
  };
  for (const token of tokensOf(p, r)) {
    if (token === "page") {
      if (children.length > 0) commit();
      breakBefore = true;
    } else children.push(token);
  }
  commit();
  return { blocks, sect: firstChild(pPr ?? NONE, "sectPr") };
}

function blockElements(node: XmlElement): XmlElement[] {
  const out: XmlElement[] = [];
  for (const child of childElements(node)) {
    if (localName(child.name) === "sdt") out.push(...blockElements(firstChild(child, "sdtContent") ?? NONE));
    else out.push(child);
  }
  return out;
}

function cellOf(tc: XmlElement, r: Reader): NewNode {
  const props: Props = {};
  const tcPr = firstChild(tc, "tcPr");
  if (tcPr) {
    const span = integer(valOf(firstChild(tcPr, "gridSpan")));
    if (span && span > 1) props.colSpan = span;
    const merge = firstChild(tcPr, "vMerge");
    if (merge) props.vMerge = attr(merge, "val") === "restart" ? "restart" : "continue";
    const fill = colorFrom(valOf(firstChild(tcPr, "shd"), "fill"));
    if (fill) props.shading = fill;
    const borders = bordersFrom(firstChild(tcPr, "tcBorders"));
    if (borders) props.borders = borders;
  }
  // A cell is one text slot: its paragraphs are joined with line breaks.
  const tokens: Token[] = [];
  const paragraphs = (node: XmlElement): XmlElement[] =>
    blockElements(node).flatMap((c) => (localName(c.name) === "p" ? [c] : ["tbl", "tr", "tc"].includes(localName(c.name)) ? paragraphs(c) : []));
  paragraphs(tc).forEach((p, i) => {
    if (i > 0) pushRun(tokens, "\n", {});
    for (const token of tokensOf(p, r)) {
      if (token === "page") continue;
      if (token.type === "run") {
        const { text, ...marks } = token.props as Props;
        pushRun(tokens, String(text ?? ""), marks);
      } else tokens.push(token);
    }
  });
  return { type: "cell", props, children: tokens as NewNode[] };
}

function tableOf(tbl: XmlElement, r: Reader): NewNode {
  const props: Props = {};
  const tblPr = firstChild(tbl, "tblPr");
  if (tblPr) {
    const borders = bordersFrom(firstChild(tblPr, "tblBorders"));
    if (borders) props.borders = borders;
    const w = firstChild(tblPr, "tblW");
    const width = w && (attr(w, "type") ?? "dxa") !== "auto" ? integer(attr(w, "w")) : undefined;
    if (width && width > 0) props.width = width;
  }
  const rows = childElements(tbl, "tr")
    .map((tr) => childElements(tr, "tc").map((tc) => cellOf(tc, r)))
    .filter((cells) => cells.length > 0)
    .map((cells): NewNode => ({ type: "row", children: cells }));
  return { type: "table", props, children: rows.length > 0 ? rows : [{ type: "row", children: [{ type: "cell" }] }] };
}

function blocksOf(container: XmlElement, r: Reader): { blocks: NewNode[]; sect?: XmlElement } {
  const blocks: NewNode[] = [];
  let sect: XmlElement | undefined;
  for (const child of blockElements(container)) {
    const name = localName(child.name);
    if (name === "sectPr") sect = child;
    else if (name === "tbl") blocks.push(tableOf(child, r));
    else if (name === "p") {
      const parsed = paragraphBlocks(child, r);
      blocks.push(...parsed.blocks);
      if (parsed.sect) sect = parsed.sect;
    }
  }
  return { blocks, sect };
}

function pageOf(sect: XmlElement | undefined): Props | undefined {
  if (!sect) return undefined;
  const page: Props = {};
  const size = firstChild(sect, "pgSz");
  if (size) {
    const [w, h] = [integer(attr(size, "w")), integer(attr(size, "h"))];
    const orient = attr(size, "orient");
    if (w) page.width = w;
    if (h) page.height = h;
    if (orient === "portrait" || orient === "landscape") page.orient = orient;
  }
  const mar = firstChild(sect, "pgMar");
  for (const [key, name] of [["marginTop", "top"], ["marginRight", "right"], ["marginBottom", "bottom"], ["marginLeft", "left"], ["marginHeader", "header"], ["marginFooter", "footer"]] as const) {
    const v = mar ? integer(attr(mar, name)) : undefined;
    if (v !== undefined) page[key] = v;
  }
  return Object.keys(page).length > 0 ? page : undefined;
}

function storiesOf(sect: XmlElement | undefined, tag: "headerReference" | "footerReference", r: Reader): NewNode[] {
  const stories: NewNode[] = [];
  for (const ref of sect ? childElements(sect, tag) : []) {
    const rel = relById(r, attr(ref, "id"));
    const root = rel ? xmlOf(r.pkg.parts[rel.target]) : null;
    if (!rel || !root) continue;
    const kind = attr(ref, "type");
    const blocks = blocksOf(root, { ...r, source: rel.target }).blocks;
    stories.push({ type: tag === "headerReference" ? "header" : "footer", props: { kind: kind === "first" || kind === "even" ? kind : "default" }, children: blocks });
  }
  return stories;
}

/** The main document part of a .docx package, or null when the package is not one. */
export function mainPart(pkg: OoxmlPackage): string | null {
  const rel = relByType(pkg, "", OFFICE_DOCUMENT);
  return rel && pkg.parts[rel.target] ? rel.target : null;
}

/** A .docx package as the rich-text tree. */
export function decodeDocx(pkg: OoxmlPackage): { tree: NewNode } | { error: string } {
  const main = mainPart(pkg);
  if (!main) return { error: "The package has no main document part (an officeDocument relationship)." };
  const root = xmlOf(pkg.parts[main]);
  if (!root) return { error: `${main} is not readable XML.` };
  const body = firstChild(root, "body");
  if (!body) return { error: "The document has no body." };
  const style = relByType(pkg, main, REL_STYLES);
  const numbering = relByType(pkg, main, REL_NUMBERING);
  const r: Reader = { pkg, source: main, styles: parseStyles(style ? xmlOf(pkg.parts[style.target]) : null), numbering: parseNumbering(numbering ? xmlOf(pkg.parts[numbering.target]) : null), media: {} };
  const { blocks, sect } = blocksOf(body, r);
  const children = [...(blocks.length > 0 ? blocks : [{ type: "block", props: { style: "paragraph" } }]), ...storiesOf(sect, "headerReference", r), ...storiesOf(sect, "footerReference", r)];
  const props: Props = {};
  const page = pageOf(sect);
  if (page) props.page = page;
  if (Object.keys(r.media).length > 0) props.media = r.media;
  return { tree: { id: "root", type: "doc", props, children } };
}

// ---------- writing ----------

type Writer = {
  pkg: OoxmlPackage;
  media: Record<string, { contentType?: unknown; data?: unknown }>;
  /** Image part name by media key, and the relationship ids of the part being written. */
  imageParts: Map<string, string>;
  rels: OoxmlRel[];
  ids: () => string;
  numbers: { numId: number; ordered: boolean }[];
  pictures: number;
  error?: string;
};

function idFactory(used: Set<string>): () => string {
  let n = 1;
  return () => {
    let id = `rId${n++}`;
    while (used.has(id)) id = `rId${n++}`;
    used.add(id);
    return id;
  };
}

function rPr(m: Props): string {
  const parts: string[] = [];
  if (typeof m.fontFamily === "string" && m.fontFamily) {
    const f = escapeAttr(m.fontFamily);
    parts.push(`<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>`);
  }
  if (m.bold) parts.push("<w:b/><w:bCs/>");
  if (m.italic) parts.push("<w:i/><w:iCs/>");
  if (m.underline) parts.push(`<w:u w:val="single"/>`);
  if (m.strike) parts.push("<w:strike/>");
  const size = num(m.fontSize);
  if (size && size > 0) parts.push(`<w:sz w:val="${pxToHalfPoints(size)}"/><w:szCs w:val="${pxToHalfPoints(size)}"/>`);
  const color = colorTo(m.color);
  if (color) parts.push(`<w:color w:val="${color}"/>`);
  const fill = colorTo(m.background);
  if (fill) {
    const highlight = Object.entries(HIGHLIGHTS).find(([, hex]) => hex === fill)?.[0];
    if (highlight) parts.push(`<w:highlight w:val="${highlight}"/>`);
    parts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`);
  }
  return parts.length > 0 ? `<w:rPr>${parts.join("")}</w:rPr>` : "";
}

function textXml(text: string, props: string): string {
  return text
    .split(/(\n|\t)/)
    .filter(Boolean)
    .map((part) => (part === "\n" ? `<w:r>${props}<w:br/></w:r>` : part === "\t" ? `<w:r>${props}<w:tab/></w:r>` : `<w:r>${props}<w:t xml:space="preserve">${escapeText(part)}</w:t></w:r>`))
    .join("");
}

function extensionFor(type: string): string {
  return { "image/jpeg": "jpg", "image/gif": "gif", "image/bmp": "bmp", "image/tiff": "tif", "image/svg+xml": "svg", "image/webp": "webp" }[type] ?? "png";
}

function imageXml(props: Props, w: Writer): string {
  const key = typeof props.media === "string" ? props.media : "";
  const file = w.media[key];
  const data = fromBase64(file?.data);
  if (!data) {
    w.error ??= `The image "${key}" is not in the document's media.`;
    return "";
  }
  let part = w.imageParts.get(key);
  if (!part) {
    const contentType = typeof file?.contentType === "string" ? file.contentType : "image/png";
    part = /^word\/media\/[^/]+$/.test(key) && !w.pkg.parts[key] ? key : "";
    for (let i = 1; !part; i++) if (!w.pkg.parts[`word/media/image${i}.${extensionFor(contentType)}`]) part = `word/media/image${i}.${extensionFor(contentType)}`;
    w.pkg.parts[part] = { contentType, data };
    w.imageParts.set(key, part);
  }
  let rel = w.rels.find((r) => r.type === REL_IMAGE && r.target === part);
  if (!rel) {
    rel = { id: w.ids(), type: REL_IMAGE, target: part };
    w.rels.push(rel);
  }
  const cx = num(props.width) && (props.width as number) > 0 ? Math.round(props.width as number) : 914400;
  const cy = num(props.height) && (props.height as number) > 0 ? Math.round(props.height as number) : 914400;
  const alt = escapeAttr(typeof props.alt === "string" && props.alt ? props.alt : "Picture");
  const id = ++w.pictures;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="${alt}" descr="${alt}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${alt}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function runsXml(children: NewNode[] | undefined, w: Writer): string {
  let xml = "";
  for (const child of children ?? []) {
    const props = child.props ?? {};
    if (child.type === "run" && typeof props.text === "string") xml += textXml(props.text, rPr(props));
    else if (child.type === "image") xml += imageXml(props, w);
  }
  return xml || "<w:r><w:t></w:t></w:r>";
}

function pPr(p: Props, extra: string): string {
  const parts: string[] = extra ? [extra] : [];
  if (p.pageBreakBefore) parts.push("<w:pageBreakBefore/>");
  const spacing = [["before", p.spaceBefore], ["after", p.spaceAfter], ["line", p.line]].filter(([, v]) => num(v) !== undefined).map(([k, v]) => `w:${k}="${num(v)}"`);
  if (["auto", "exact", "atLeast"].includes(p.lineRule as string)) spacing.push(`w:lineRule="${p.lineRule}"`);
  if (spacing.length > 0) parts.push(`<w:spacing ${spacing.join(" ")}/>`);
  const ind: string[] = [];
  if (num(p.indentLeft) !== undefined) ind.push(`w:left="${num(p.indentLeft)}"`);
  if (num(p.indentRight) !== undefined) ind.push(`w:right="${num(p.indentRight)}"`);
  const first = num(p.indentFirst);
  if (first !== undefined) ind.push(first >= 0 ? `w:firstLine="${first}"` : `w:hanging="${-first}"`);
  if (ind.length > 0) parts.push(`<w:ind ${ind.join(" ")}/>`);
  if (["left", "center", "right", "justify"].includes(p.align as string)) parts.push(`<w:jc w:val="${p.align === "justify" ? "both" : p.align}"/>`);
  return parts.length > 0 ? `<w:pPr>${parts.join("")}</w:pPr>` : "";
}

function bordersXml(tag: string, borders: unknown): string {
  if (!borders || typeof borders !== "object") return "";
  const sides = BORDER_SIDES.map((side) => {
    const b = (borders as Borders)[side];
    if (!b) return "";
    return `<w:${side} w:val="${escapeAttr(b.style || "single")}" w:sz="${num(b.size) ?? 4}" w:space="0" w:color="${colorTo(b.color) ?? "000000"}"/>`;
  }).join("");
  return sides ? `<${tag}>${sides}</${tag}>` : "";
}

function tableXml(table: NewNode, w: Writer): string {
  const rows = (table.children ?? []).filter((r) => r.type === "row");
  const span = (cell: NewNode) => Math.max(1, Math.floor(num(cell.props?.colSpan) ?? 1));
  const columns = Math.max(1, ...rows.map((r) => (r.children ?? []).filter((c) => c.type === "cell").reduce((n, c) => n + span(c), 0)));
  const width = num(table.props?.width) && (table.props?.width as number) > 0 ? (table.props?.width as number) : columns * 2400;
  const col = Math.max(1, Math.round(width / columns));
  const grid = Array.from({ length: columns }, () => `<w:gridCol w:w="${col}"/>`).join("");
  const body = rows
    .map((row) => {
      const cells = (row.children ?? []).filter((c) => c.type === "cell").map((cell) => {
        const p = cell.props ?? {};
        const tcPr = [`<w:tcW w:w="${col * span(cell)}" w:type="dxa"/>`];
        if (span(cell) > 1) tcPr.push(`<w:gridSpan w:val="${span(cell)}"/>`);
        if (p.vMerge === "restart" || p.vMerge === "continue") tcPr.push(`<w:vMerge w:val="${p.vMerge}"/>`);
        const fill = colorTo(p.shading);
        if (fill) tcPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`);
        tcPr.push(bordersXml("w:tcBorders", p.borders));
        // A cell's line breaks become its paragraphs again.
        const lines: NewNode[][] = [[]];
        for (const child of cell.children ?? []) {
          if (child.type !== "run") {
            lines[lines.length - 1]?.push(child);
            continue;
          }
          String(child.props?.text ?? "").split("\n").forEach((part, i) => {
            if (i > 0) lines.push([]);
            if (part) lines[lines.length - 1]?.push({ type: "run", props: { ...child.props, text: part } });
          });
        }
        return `<w:tc><w:tcPr>${tcPr.join("")}</w:tcPr>${lines.map((line) => `<w:p>${runsXml(line, w)}</w:p>`).join("")}</w:tc>`;
      });
      return `<w:tr>${cells.join("")}</w:tr>`;
    })
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/>${bordersXml("w:tblBorders", table.props?.borders)}</w:tblPr><w:tblGrid>${grid}</w:tblGrid>${body}</w:tbl>`;
}

function blocksXml(nodes: NewNode[], w: Writer): string {
  let xml = "";
  let list: { style: string; numId: number } | null = null;
  for (const node of nodes) {
    const p = node.props ?? {};
    if (node.type === "table") {
      list = null;
      xml += tableXml(node, w);
      continue;
    }
    if (node.type !== "block") continue;
    let extra = "";
    if (p.style === "bullet" || p.style === "number") {
      if (!list || list.style !== p.style) {
        list = { style: p.style, numId: w.numbers.length + 1 };
        w.numbers.push({ numId: list.numId, ordered: p.style === "number" });
      }
      extra = `<w:numPr><w:ilvl w:val="${Math.max(0, Math.min(8, num(p.listLevel) ?? 0))}"/><w:numId w:val="${list.numId}"/></w:numPr>`;
    } else {
      list = null;
      if (p.style === "heading") extra = `<w:pStyle w:val="Heading${Math.max(1, Math.min(6, num(p.level) ?? 1))}"/>`;
    }
    const flow: Props = {};
    for (const key of FLOW_KEYS) if (p[key] !== undefined) flow[key] = p[key];
    xml += `<w:p>${pPr(flow, extra)}${runsXml(node.children, w)}</w:p>`;
  }
  return xml;
}

const STYLES_XML = `${DECL}<w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[1, 2, 3, 4, 5, 6]
  .map((l) => `<w:style w:type="paragraph" w:styleId="Heading${l}"><w:name w:val="heading ${l}"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="${l}"/><w:qFormat/><w:pPr><w:outlineLvl w:val="${l - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${32 - (l - 1) * 2}"/></w:rPr></w:style>`)
  .join("")}</w:styles>`;

function numberingXml(entries: { numId: number; ordered: boolean }[]): string {
  const abs = (id: number, fmt: string, text: string) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`;
  const nums = entries.map((e) => `<w:num w:numId="${e.numId}"><w:abstractNumId w:val="${e.ordered ? 1 : 0}"/></w:num>`).join("");
  return `${DECL}<w:numbering xmlns:w="${W}">${abs(0, "bullet", "•")}${abs(1, "decimal", "%1.")}${nums}</w:numbering>`;
}

/** Drop the parts this codec writes (styles, numbering, headers, footers, pictures) and their relationships. */
function dropOwned(pkg: OoxmlPackage, main: string): void {
  const kept: OoxmlRel[] = [];
  for (const rel of relsOf(pkg, main)) {
    if (!rel.external && OWNED.has(rel.type)) {
      for (const inner of relsOf(pkg, rel.target)) if (!inner.external && inner.type === REL_IMAGE) delete pkg.parts[inner.target];
      delete pkg.parts[rel.target];
      delete pkg.rels[rel.target];
    } else kept.push(rel);
  }
  pkg.rels[main] = kept;
}

/**
 * The rich-text tree as a .docx package. Given the package the tree came from, its other parts (comments,
 * footnotes, themes, document properties…) and their relationships are kept as they were.
 */
export function encodeDocx(tree: NewNode | TreeNode, base?: OoxmlPackage): { package: OoxmlPackage } | { error: string } {
  if (!tree || typeof tree !== "object" || !Array.isArray(tree.children)) return { error: "The tree is not a rich-text document." };
  const pkg: OoxmlPackage = { parts: { ...(base?.parts ?? {}) }, rels: Object.fromEntries(Object.entries(base?.rels ?? {}).map(([k, v]) => [k, [...v]])) };
  const main = (base && mainPart(base)) || "word/document.xml";
  dropOwned(pkg, main);
  const rels = pkg.rels[main] ?? [];
  const ids = idFactory(new Set(rels.map((r) => r.id)));
  const rootProps = (tree.props ?? {}) as Props;
  const media = rootProps.media && typeof rootProps.media === "object" ? (rootProps.media as Writer["media"]) : {};
  const w: Writer = { pkg, media, imageParts: new Map(), rels, ids, numbers: [], pictures: 0 };
  const children = tree.children as NewNode[];
  const body = blocksXml(children.filter((c) => c.type === "block" || c.type === "table"), w);

  const refs: string[] = [];
  let count = { header: 0, footer: 0 };
  for (const story of children.filter((c) => c.type === "header" || c.type === "footer")) {
    const kind = story.type as "header" | "footer";
    count = { ...count, [kind]: count[kind] + 1 };
    let part = `word/${kind}${count[kind]}.xml`;
    for (let i = count[kind]; pkg.parts[part]; i++) part = `word/${kind}${i + 1}.xml`;
    const storyRels: OoxmlRel[] = [];
    const sw: Writer = { ...w, rels: storyRels, ids: idFactory(new Set()) };
    const xml = `${DECL}<w:${kind === "header" ? "hdr" : "ftr"} ${ROOT_NS}>${blocksXml(story.children ?? [], sw) || "<w:p/>"}</w:${kind === "header" ? "hdr" : "ftr"}>`;
    w.pictures = sw.pictures;
    w.error ??= sw.error;
    pkg.parts[part] = { contentType: kind === "header" ? CT_HEADER : CT_FOOTER, data: new TextEncoder().encode(xml) };
    if (storyRels.length > 0) pkg.rels[part] = storyRels;
    const id = ids();
    rels.push({ id, type: kind === "header" ? REL_HEADER : REL_FOOTER, target: part });
    const type = ["first", "even"].includes(story.props?.kind as string) ? (story.props?.kind as string) : "default";
    refs.push(`<w:${kind}Reference w:type="${type}" r:id="${id}"/>`);
  }
  if (w.error) return { error: w.error };
  refs.sort((a, b) => Number(a.startsWith("<w:footer")) - Number(b.startsWith("<w:footer")));

  const page = (rootProps.page && typeof rootProps.page === "object" ? rootProps.page : {}) as Props;
  const orient = page.orient === "portrait" || page.orient === "landscape" ? ` w:orient="${page.orient}"` : "";
  const t = (v: unknown, fallback: number) => num(v) ?? fallback;
  const sect = `<w:sectPr>${refs.join("")}<w:pgSz w:w="${t(page.width, 12240)}" w:h="${t(page.height, 15840)}"${orient}/><w:pgMar w:top="${t(page.marginTop, 1440)}" w:right="${t(page.marginRight, 1440)}" w:bottom="${t(page.marginBottom, 1440)}" w:left="${t(page.marginLeft, 1440)}" w:header="${t(page.marginHeader, 720)}" w:footer="${t(page.marginFooter, 720)}" w:gutter="0"/></w:sectPr>`;
  const encoder = new TextEncoder();
  pkg.parts[main] = { contentType: CT_DOCUMENT, data: encoder.encode(`${DECL}<w:document ${ROOT_NS}><w:body>${body}${sect}</w:body></w:document>`) };
  const stylesPart = main.replace(/[^/]+$/, "styles.xml");
  pkg.parts[stylesPart] = { contentType: CT_STYLES, data: encoder.encode(STYLES_XML) };
  rels.push({ id: ids(), type: REL_STYLES, target: stylesPart });
  if (w.numbers.length > 0) {
    const numberingPart = main.replace(/[^/]+$/, "numbering.xml");
    pkg.parts[numberingPart] = { contentType: CT_NUMBERING, data: encoder.encode(numberingXml(w.numbers)) };
    rels.push({ id: ids(), type: REL_NUMBERING, target: numberingPart });
  }
  pkg.rels[main] = rels;
  const packageRels = pkg.rels[""] ?? [];
  if (!packageRels.some((r) => r.type === OFFICE_DOCUMENT && r.target === main)) {
    const used = new Set(packageRels.map((r) => r.id));
    pkg.rels[""] = [...packageRels.filter((r) => r.type !== OFFICE_DOCUMENT), { id: idFactory(used)(), type: OFFICE_DOCUMENT, target: main }];
  }
  return { package: pkg };
}
