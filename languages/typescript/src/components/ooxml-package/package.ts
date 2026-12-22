// SPDX-License-Identifier: Apache-2.0
import { cleanZipName } from "../zip-codec/zip.js";
import { attr, childElements, decodeXmlBytes, parseXml, writeXml, type XmlElement } from "../xml-codec/xml.js";

/** A relationship from a part (or the package, source "") to another part or an outside address. */
export type OoxmlRel = { id: string; type: string; target: string; external?: boolean };
/** A part of the package: its bytes and content type. */
export type OoxmlPart = { contentType: string; data: Uint8Array };
/**
 * An Office Open XML package (a .docx, .xlsx, or .pptx) as parts and relationships, without its bookkeeping
 * files: [Content_Types].xml becomes each part's contentType, and every _rels/*.rels becomes rels[source].
 * An internal target is the full part name ("word/media/image1.png"); an external one keeps its address.
 */
export type OoxmlPackage = { parts: Record<string, OoxmlPart>; rels: Record<string, OoxmlRel[]> };

const TYPES_NS = "http://schemas.openxmlformats.org/package/2006/content-types";
const RELS_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const RELS_TYPE = "application/vnd.openxmlformats-package.relationships+xml";
export const OFFICE_DOCUMENT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";

/** The .rels file that holds a part's relationships ("" is the package's own). */
export function relsPath(part: string): string {
  if (!part) return "_rels/.rels";
  const bits = part.split("/");
  const file = bits.pop() ?? part;
  return [...bits, "_rels", `${file}.rels`].join("/");
}

/** The part a .rels file describes, or null when the name is not a .rels file. */
function sourceOf(name: string): string | null {
  if (name === "_rels/.rels") return "";
  const match = /^(.*?)(?:^|\/)_rels\/([^/]+)\.rels$/.exec(name);
  if (!match) return null;
  return match[1] ? `${match[1]}/${match[2]}` : (match[2] ?? null);
}

/** A target as a full part name, or null when it points outside the package or above its root. */
export function resolvePart(source: string, target: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
  if (target.startsWith("/")) return cleanZipName(target.slice(1));
  const parts = source ? source.split("/").slice(0, -1) : [];
  for (const segment of target.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(segment);
  }
  return cleanZipName(parts.join("/"));
}

function relativeTarget(source: string, part: string): string {
  const from = source.split("/").slice(0, -1);
  const to = part.split("/");
  let shared = 0;
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1;
  return [...from.slice(shared).map(() => ".."), ...to.slice(shared)].join("/");
}

const parsed = (bytes: Uint8Array | undefined): XmlElement | null => {
  if (!bytes) return null;
  try {
    return parseXml(decodeXmlBytes(bytes));
  } catch {
    return null;
  }
};

/** Read a package from its files (zip-codec's unpack). */
export function readPackage(files: Map<string, Uint8Array>): { package: OoxmlPackage } | { error: string } {
  const types = parsed(files.get("[Content_Types].xml"));
  if (!types) return { error: "The package has no readable [Content_Types].xml." };
  const defaults = new Map<string, string>();
  const overrides = new Map<string, string>();
  for (const node of childElements(types, "Default")) {
    const ext = attr(node, "Extension")?.toLowerCase();
    const type = attr(node, "ContentType");
    if (ext && type) defaults.set(ext, type);
  }
  for (const node of childElements(types, "Override")) {
    const name = attr(node, "PartName");
    const type = attr(node, "ContentType");
    const part = name ? cleanZipName(name.replace(/^\//, "")) : null;
    if (part && type) overrides.set(part.toLowerCase(), type);
  }
  const pkg: OoxmlPackage = { parts: {}, rels: {} };
  for (const [name, data] of files) {
    if (name === "[Content_Types].xml" || name.endsWith("/")) continue;
    const source = sourceOf(name);
    if (source !== null) {
      const root = parsed(data);
      if (!root) return { error: `${name} is not readable XML.` };
      const rels: OoxmlRel[] = [];
      for (const node of childElements(root, "Relationship")) {
        const id = attr(node, "Id");
        const type = attr(node, "Type");
        const target = attr(node, "Target");
        if (!id || !type || !target) continue;
        if (attr(node, "TargetMode")?.toLowerCase() === "external") rels.push({ id, type, target, external: true });
        else {
          const part = resolvePart(source, target);
          if (part) rels.push({ id, type, target: part });
        }
      }
      pkg.rels[source] = rels;
      continue;
    }
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    pkg.parts[name] = { contentType: overrides.get(name.toLowerCase()) ?? defaults.get(ext) ?? "application/octet-stream", data };
  }
  return { package: pkg };
}

const el = (name: string, attrs: Record<string, string>, children: XmlElement[] = []): XmlElement => ({ name, attrs, children });

/** Write a package as files for zip-codec's pack: its parts, [Content_Types].xml, and the .rels files. */
export function writePackage(pkg: OoxmlPackage): { files: Map<string, Uint8Array> } | { error: string } {
  const files = new Map<string, Uint8Array>();
  const encoder = new TextEncoder();
  const overrides: XmlElement[] = [];
  for (const [key, part] of Object.entries(pkg.parts ?? {})) {
    const name = cleanZipName(key);
    if (!name || name === "[Content_Types].xml" || sourceOf(name) !== null) return { error: `"${key}" is not a part name a package can hold.` };
    if (!(part?.data instanceof Uint8Array) || typeof part.contentType !== "string") return { error: `The part "${key}" needs bytes and a content type.` };
    files.set(name, part.data);
    overrides.push(el("Override", { PartName: `/${name}`, ContentType: part.contentType }));
  }
  for (const [source, rels] of Object.entries(pkg.rels ?? {})) {
    if (source && !files.has(source)) return { error: `Relationships come from "${source}", which is not a part.` };
    const nodes = (rels ?? []).map((rel) => {
      if (rel.external) return el("Relationship", { Id: rel.id, Type: rel.type, Target: rel.target, TargetMode: "External" });
      return el("Relationship", { Id: rel.id, Type: rel.type, Target: source ? relativeTarget(source, rel.target) : rel.target });
    });
    if (nodes.length > 0) files.set(relsPath(source), encoder.encode(writeXml(el("Relationships", { xmlns: RELS_NS }, nodes))));
  }
  const types = el("Types", { xmlns: TYPES_NS }, [el("Default", { Extension: "rels", ContentType: RELS_TYPE }), el("Default", { Extension: "xml", ContentType: "application/xml" }), ...overrides]);
  files.set("[Content_Types].xml", encoder.encode(writeXml(types)));
  return { files };
}
