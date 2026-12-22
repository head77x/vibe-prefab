// SPDX-License-Identifier: Apache-2.0
/**
 * The codec's own picture of a Word document, as WordprocessingML describes it. It is internal: the codec
 * answers and takes a document-tree (see tree.ts), which is what the rich-text-editor edits.
 */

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

/** An inline picture. width and height are English Metric Units (914400 is one inch). `media` names an entry of the document's media. */
export type RichImage = {
  media: string;
  width?: number;
  height?: number;
  alt?: string;
};

export type RichRun = { text: string; image?: RichImage } & RichMark;

export type RichAlign = "left" | "center" | "right" | "justify";

/**
 * Layout shared by paragraphs, headings, and list items.
 * Spacing and indents are twips (1440 is one inch). With lineRule "auto", a line of 240 is single spacing.
 */
export type RichParagraphProps = {
  align?: RichAlign;
  spaceBefore?: number;
  spaceAfter?: number;
  line?: number;
  lineRule?: "auto" | "exact" | "atLeast";
  indentLeft?: number;
  indentRight?: number;
  /** First-line indent in twips. Negative is a hanging indent. */
  indentFirst?: number;
  pageBreakBefore?: boolean;
};

export type RichParagraph = { type: "paragraph"; runs: RichRun[] } & RichParagraphProps;
export type RichHeading = { type: "heading"; level: number; runs: RichRun[] } & RichParagraphProps;
export type RichListItem = { runs: RichRun[]; level?: number } & RichParagraphProps;
export type RichList = { type: "list"; ordered: boolean; items: RichListItem[] };

export type RichBorder = { style?: string; size?: number; color?: string };
export type RichBorders = {
  top?: RichBorder;
  left?: RichBorder;
  bottom?: RichBorder;
  right?: RichBorder;
  insideH?: RichBorder;
  insideV?: RichBorder;
};

export type RichCell = {
  runs: RichRun[];
  /** How many grid columns this cell covers (OOXML gridSpan). */
  colSpan?: number;
  /** Vertical merge. "continue" extends the restarted cell above. */
  vMerge?: "restart" | "continue";
  shading?: string;
  borders?: RichBorders;
};

export type RichTable = { type: "table"; rows: { cells: RichCell[] }[]; borders?: RichBorders; width?: number };
export type RichBlock = RichParagraph | RichHeading | RichList | RichTable;

/** Page setup in twips. */
export type RichPageSetup = {
  width?: number;
  height?: number;
  orient?: "portrait" | "landscape";
  marginTop?: number;
  marginRight?: number;
  marginBottom?: number;
  marginLeft?: number;
  marginHeader?: number;
  marginFooter?: number;
};

export type RichHeaderKind = "default" | "first" | "even";
/** A header or footer story. kind selects the default, first-page, or even-page story. */
export type RichStory = { kind?: RichHeaderKind; blocks: RichBlock[] };

/** Embedded image bytes, base64, so a document snapshot stays text. */
export type RichMedia = { contentType: string; data: string };

/** An OOXML part this editor does not change. data is UTF-8 text or base64 bytes. */
export type RichPart = { contentType?: string; data: string; encoding: "utf8" | "base64" };

/** A package relationship kept so an untouched part stays connected. */
export type RichRel = { id: string; type: string; target: string; targetMode?: string };

export type RichDocument = {
  blocks: RichBlock[];
  headers?: RichStory[];
  footers?: RichStory[];
  page?: RichPageSetup;
  media?: Record<string, RichMedia>;
  preservedParts?: Record<string, RichPart>;
  /** Relationships from word/_rels/document.xml.rels that point at preserved parts. */
  preservedRels?: RichRel[];
  /** Relationships from _rels/.rels other than the main document. */
  preservedPackageRels?: RichRel[];
};

const MARK_BOOL = ["bold", "italic", "underline", "strike"] as const;
type BoolMark = (typeof MARK_BOOL)[number];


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

export function runWith(text: string, marks: RichMark, image?: RichImage): RichRun {
  const run: RichRun = { text };
  if (marks.fontFamily) run.fontFamily = marks.fontFamily;
  if (marks.fontSize) run.fontSize = marks.fontSize;
  if (marks.bold) run.bold = true;
  if (marks.italic) run.italic = true;
  if (marks.underline) run.underline = true;
  if (marks.strike) run.strike = true;
  if (marks.color) run.color = marks.color;
  if (marks.background) run.background = marks.background;
  if (image) run.image = { media: image.media, ...(image.width ? { width: image.width } : {}), ...(image.height ? { height: image.height } : {}), ...(image.alt ? { alt: image.alt } : {}) };
  return run;
}

export function flowProps(block: RichParagraphProps, keepBreak = true): RichParagraphProps {
  const props: RichParagraphProps = {};
  if (block.align) props.align = block.align;
  if (block.spaceBefore !== undefined) props.spaceBefore = block.spaceBefore;
  if (block.spaceAfter !== undefined) props.spaceAfter = block.spaceAfter;
  if (block.line !== undefined) props.line = block.line;
  if (block.lineRule) props.lineRule = block.lineRule;
  if (block.indentLeft !== undefined) props.indentLeft = block.indentLeft;
  if (block.indentRight !== undefined) props.indentRight = block.indentRight;
  if (block.indentFirst !== undefined) props.indentFirst = block.indentFirst;
  if (keepBreak && block.pageBreakBefore) props.pageBreakBefore = true;
  return props;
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
    if (!run.text && !run.image) continue;
    const prev = out[out.length - 1];
    if (prev && !prev.image && !run.image && sameMarks(prev, run)) prev.text += run.text;
    else out.push(runWith(run.text, marksOf(run), run.image));
  }
  return out.length > 0 ? out : [{ text: "" }];
}

const clampLevel = (level: number) => Math.max(1, Math.min(6, level | 0 || 1));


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

function normalizeImage(value: unknown): RichImage | undefined | null {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") return null;
  const raw = value as RichImage;
  if (typeof raw.media !== "string" || !raw.media || raw.media.length > 200 || raw.media.includes("..") || /[\\<>]/.test(raw.media)) return null;
  const image: RichImage = { media: raw.media };
  if (raw.width !== undefined) {
    if (typeof raw.width !== "number" || !Number.isFinite(raw.width) || raw.width <= 0) return null;
    image.width = Math.round(raw.width);
  }
  if (raw.height !== undefined) {
    if (typeof raw.height !== "number" || !Number.isFinite(raw.height) || raw.height <= 0) return null;
    image.height = Math.round(raw.height);
  }
  if (raw.alt !== undefined) {
    if (typeof raw.alt !== "string" || raw.alt.length > 200) return null;
    if (raw.alt) image.alt = raw.alt;
  }
  return image;
}

const FLOW_NUMBERS = ["spaceBefore", "spaceAfter", "line", "indentLeft", "indentRight", "indentFirst"] as const;

function normalizeFlow(value: unknown): RichParagraphProps | null {
  if (!value || typeof value !== "object") return {};
  const raw = value as RichParagraphProps;
  const props: RichParagraphProps = {};
  if (raw.align !== undefined) {
    if (raw.align !== "left" && raw.align !== "center" && raw.align !== "right" && raw.align !== "justify") return null;
    props.align = raw.align;
  }
  for (const key of FLOW_NUMBERS) {
    const n = raw[key];
    if (n === undefined) continue;
    if (typeof n !== "number" || !Number.isFinite(n)) return null;
    props[key] = Math.round(n);
  }
  if (raw.lineRule !== undefined) {
    if (raw.lineRule !== "auto" && raw.lineRule !== "exact" && raw.lineRule !== "atLeast") return null;
    props.lineRule = raw.lineRule;
  }
  if (raw.pageBreakBefore) props.pageBreakBefore = true;
  return props;
}

const BORDER_SIDES = ["top", "left", "bottom", "right", "insideH", "insideV"] as const;

function normalizeBorder(value: unknown): RichBorder | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as RichBorder;
  const border: RichBorder = {};
  if (raw.style !== undefined) {
    if (typeof raw.style !== "string" || !raw.style || raw.style.length > 40) return null;
    border.style = raw.style;
  }
  if (raw.size !== undefined) {
    if (typeof raw.size !== "number" || !Number.isFinite(raw.size) || raw.size < 0) return null;
    border.size = Math.round(raw.size);
  }
  if (raw.color !== undefined) {
    const color = safeColor(raw.color);
    if (!color) return null;
    border.color = color;
  }
  return border;
}

function normalizeBorders(value: unknown): RichBorders | undefined | null {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") return null;
  const raw = value as RichBorders;
  const borders: RichBorders = {};
  for (const side of BORDER_SIDES) {
    if (raw[side] === undefined) continue;
    const border = normalizeBorder(raw[side]);
    if (!border) return null;
    borders[side] = border;
  }
  return borders;
}

function normalizeRuns(value: unknown): RichRun[] | null {
  if (!Array.isArray(value)) return null;
  const runs: RichRun[] = [];
  for (const run of value) {
    if (!run || typeof run !== "object" || typeof (run as RichRun).text !== "string") return null;
    const image = normalizeImage((run as RichRun).image);
    if (image === null) return null;
    runs.push(runWith((run as RichRun).text, sanitizeMarks(run), image));
  }
  return mergeRuns(runs);
}

function normalizeCell(value: unknown): RichCell | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as RichCell;
  const runs = normalizeRuns(raw.runs);
  if (!runs) return null;
  const cell: RichCell = { runs };
  if (raw.colSpan !== undefined) {
    if (typeof raw.colSpan !== "number" || !Number.isFinite(raw.colSpan) || raw.colSpan < 1) return null;
    if (raw.colSpan > 1) cell.colSpan = Math.min(64, Math.floor(raw.colSpan));
  }
  if (raw.vMerge !== undefined) {
    if (raw.vMerge !== "restart" && raw.vMerge !== "continue") return null;
    cell.vMerge = raw.vMerge;
  }
  if (raw.shading !== undefined) {
    const shading = safeColor(raw.shading);
    if (!shading) return null;
    cell.shading = shading;
  }
  const borders = normalizeBorders(raw.borders);
  if (borders === null) return null;
  if (borders && Object.keys(borders).length > 0) cell.borders = borders;
  return cell;
}

function normalizeBlock(value: unknown): RichBlock | null {
  if (!value || typeof value !== "object") return null;
  const block = value as RichBlock;
  if (block.type === "paragraph" || block.type === "heading") {
    const runs = normalizeRuns(block.runs);
    const props = normalizeFlow(block);
    if (!runs || !props) return null;
    return block.type === "heading" ? { type: "heading", level: clampLevel(block.level), runs, ...props } : { type: "paragraph", runs, ...props };
  }
  if (block.type === "list") {
    if (!Array.isArray(block.items) || block.items.length === 0) return null;
    const items: RichListItem[] = [];
    for (const item of block.items) {
      if (!item || typeof item !== "object") return null;
      const runs = normalizeRuns((item as RichListItem).runs);
      const props = normalizeFlow(item);
      if (!runs || !props) return null;
      const next: RichListItem = { runs, ...props };
      const level = (item as RichListItem).level;
      if (level !== undefined) {
        if (typeof level !== "number" || !Number.isFinite(level) || level < 0) return null;
        if (level > 0) next.level = Math.min(8, Math.floor(level));
      }
      items.push(next);
    }
    return { type: "list", ordered: !!block.ordered, items };
  }
  if (block.type === "table") {
    if (!Array.isArray(block.rows) || block.rows.length === 0) return null;
    const rows: { cells: RichCell[] }[] = [];
    for (const row of block.rows) {
      if (!row || !Array.isArray(row.cells) || row.cells.length === 0) return null;
      const cells: RichCell[] = [];
      for (const cell of row.cells) {
        const parsed = normalizeCell(cell);
        if (!parsed) return null;
        cells.push(parsed);
      }
      rows.push({ cells });
    }
    const table: RichTable = { type: "table", rows };
    const borders = normalizeBorders(block.borders);
    if (borders === null) return null;
    if (borders && Object.keys(borders).length > 0) table.borders = borders;
    if (block.width !== undefined) {
      if (typeof block.width !== "number" || !Number.isFinite(block.width) || block.width < 0) return null;
      if (block.width > 0) table.width = Math.round(block.width);
    }
    return table;
  }
  return null;
}

const PAGE_NUMBERS = ["width", "height", "marginTop", "marginRight", "marginBottom", "marginLeft", "marginHeader", "marginFooter"] as const;

function normalizePage(value: unknown): RichPageSetup | undefined | null {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") return null;
  const raw = value as RichPageSetup;
  const page: RichPageSetup = {};
  for (const key of PAGE_NUMBERS) {
    const n = raw[key];
    if (n === undefined) continue;
    if (typeof n !== "number" || !Number.isFinite(n)) return null;
    page[key] = Math.round(n);
  }
  if (raw.orient !== undefined) {
    if (raw.orient !== "portrait" && raw.orient !== "landscape") return null;
    page.orient = raw.orient;
  }
  return page;
}

function normalizeStory(value: unknown): RichStory | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as RichStory).blocks)) return null;
  const blocks: RichBlock[] = [];
  for (const block of (value as RichStory).blocks) {
    const parsed = normalizeBlock(block);
    if (!parsed) return null;
    blocks.push(parsed);
  }
  const story: RichStory = { blocks: blocks.length > 0 ? blocks : [{ type: "paragraph", runs: [{ text: "" }] }] };
  const kind = (value as RichStory).kind;
  if (kind !== undefined) {
    if (kind !== "default" && kind !== "first" && kind !== "even") return null;
    story.kind = kind;
  }
  return story;
}

function normalizeStories(value: unknown): RichStory[] | undefined | null {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return null;
  const stories: RichStory[] = [];
  for (const story of value) {
    const parsed = normalizeStory(story);
    if (!parsed) return null;
    stories.push(parsed);
  }
  return stories;
}

function normalizeMedia(value: unknown): Record<string, RichMedia> | undefined | null {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const media: Record<string, RichMedia> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!key || key.length > 200 || key.includes("..") || key.startsWith("/") || /[\\<>]/.test(key)) return null;
    if (!raw || typeof raw !== "object" || typeof (raw as RichMedia).contentType !== "string" || typeof (raw as RichMedia).data !== "string") return null;
    const contentType = (raw as RichMedia).contentType.trim();
    if (!contentType || contentType.length > 120 || /[\s;]/.test(contentType)) return null;
    media[key] = { contentType, data: (raw as RichMedia).data };
  }
  return media;
}

function normalizeParts(value: unknown): Record<string, RichPart> | undefined | null {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const parts: Record<string, RichPart> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!key || key.length > 240 || key.includes("..") || key.startsWith("/") || /[\\<>]/.test(key)) return null;
    if (!raw || typeof raw !== "object" || typeof (raw as RichPart).data !== "string") return null;
    const encoding = (raw as RichPart).encoding;
    if (encoding !== "utf8" && encoding !== "base64") return null;
    const part: RichPart = { data: (raw as RichPart).data, encoding };
    const contentType = (raw as RichPart).contentType;
    if (contentType !== undefined) {
      if (typeof contentType !== "string" || !contentType.trim() || contentType.length > 160) return null;
      part.contentType = contentType.trim();
    }
    parts[key] = part;
  }
  return parts;
}

function normalizeRels(value: unknown): RichRel[] | undefined | null {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return null;
  const rels: RichRel[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const rel = raw as RichRel;
    if (typeof rel.id !== "string" || !rel.id || typeof rel.type !== "string" || !rel.type || typeof rel.target !== "string" || !rel.target) return null;
    const next: RichRel = { id: rel.id, type: rel.type, target: rel.target };
    if (rel.targetMode !== undefined) {
      if (typeof rel.targetMode !== "string" || !rel.targetMode) return null;
      next.targetMode = rel.targetMode;
    }
    rels.push(next);
  }
  return rels;
}

/** Accept a document snapshot, or null when it is not one. Word fields (images, merges, headers, page setup, preserved parts) stay. */
export function normalizeDocument(value: unknown): RichDocument | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as RichDocument).blocks)) return null;
  const raw = value as RichDocument;
  const blocks: RichBlock[] = [];
  for (const block of raw.blocks) {
    const parsed = normalizeBlock(block);
    if (!parsed) return null;
    blocks.push(parsed);
  }
  if (blocks.length === 0) return null;
  const doc: RichDocument = { blocks };
  const headers = normalizeStories(raw.headers);
  if (headers === null) return null;
  if (headers && headers.length > 0) doc.headers = headers;
  const footers = normalizeStories(raw.footers);
  if (footers === null) return null;
  if (footers && footers.length > 0) doc.footers = footers;
  const page = normalizePage(raw.page);
  if (page === null) return null;
  if (page && Object.keys(page).length > 0) doc.page = page;
  const media = normalizeMedia(raw.media);
  if (media === null) return null;
  if (media && Object.keys(media).length > 0) doc.media = media;
  const preservedParts = normalizeParts(raw.preservedParts);
  if (preservedParts === null) return null;
  if (preservedParts && Object.keys(preservedParts).length > 0) doc.preservedParts = preservedParts;
  const preservedRels = normalizeRels(raw.preservedRels);
  if (preservedRels === null) return null;
  if (preservedRels && preservedRels.length > 0) doc.preservedRels = preservedRels;
  const preservedPackageRels = normalizeRels(raw.preservedPackageRels);
  if (preservedPackageRels === null) return null;
  if (preservedPackageRels && preservedPackageRels.length > 0) doc.preservedPackageRels = preservedPackageRels;
  return doc;
}
