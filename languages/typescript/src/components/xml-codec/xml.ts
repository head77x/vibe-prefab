// SPDX-License-Identifier: Apache-2.0
/** A small XML tree. Names keep their prefixes (`w:p`); attributes keep theirs (`w:val`). */

export type XmlElement = {
  name: string;
  attrs: Record<string, string>;
  children: (XmlElement | string)[];
};

export function localName(name: string): string {
  const index = name.indexOf(":");
  return index < 0 ? name : name.slice(index + 1);
}

export function childElements(node: XmlElement, name?: string): XmlElement[] {
  const out: XmlElement[] = [];
  for (const child of node.children) {
    if (typeof child === "string") continue;
    if (!name || localName(child.name) === name) out.push(child);
  }
  return out;
}

export function firstChild(node: XmlElement, name: string): XmlElement | undefined {
  return childElements(node, name)[0];
}

export function attr(node: XmlElement, name: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(node.attrs, name)) return node.attrs[name];
  const local = localName(name);
  for (const [key, value] of Object.entries(node.attrs)) if (localName(key) === local) return value;
  return undefined;
}

export function textOf(node: XmlElement): string {
  let text = "";
  for (const child of node.children) if (typeof child === "string") text += child;
  return text;
}

export function findDescendant(node: XmlElement, name: string): XmlElement | undefined {
  if (localName(node.name) === name) return node;
  for (const child of node.children) {
    if (typeof child === "string") continue;
    const found = findDescendant(child, name);
    if (found) return found;
  }
  return undefined;
}

export function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeAttr(text: string): string {
  return escapeText(text).replace(/"/g, "&quot;");
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (all, token: string) => {
    const named = ENTITY[token];
    if (named) return named;
    const code = token.startsWith("#x") ? Number.parseInt(token.slice(2), 16) : Number.parseInt(token.slice(1), 10);
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return all;
    try {
      return String.fromCodePoint(code);
    } catch {
      return all;
    }
  });
}

type Cursor = { n: number };

function skipMisc(xml: string, cursor: Cursor): void {
  while (cursor.n < xml.length) {
    const rest = xml.slice(cursor.n);
    if (/^\s/.test(rest)) {
      cursor.n += 1;
      continue;
    }
    if (rest.startsWith("<?")) {
      const end = xml.indexOf("?>", cursor.n);
      if (end < 0) throw new Error("An XML declaration is not closed.");
      cursor.n = end + 2;
      continue;
    }
    if (rest.startsWith("<!--")) {
      const end = xml.indexOf("-->", cursor.n);
      if (end < 0) throw new Error("An XML comment is not closed.");
      cursor.n = end + 3;
      continue;
    }
    if (rest.startsWith("<!")) {
      const end = xml.indexOf(">", cursor.n);
      if (end < 0) throw new Error("An XML declaration is not closed.");
      cursor.n = end + 1;
      continue;
    }
    return;
  }
}

function isEndTag(xml: string, at: number, name: string): number {
  if (!xml.startsWith(`</${name}`, at)) return -1;
  let n = at + 2 + name.length;
  while (n < xml.length && /\s/.test(xml.charAt(n))) n += 1;
  return xml.charAt(n) === ">" ? n + 1 : -1;
}

function parseElement(xml: string, cursor: Cursor, depth: number): XmlElement {
  if (depth > 64) throw new Error("The XML is nested too deeply.");
  if (xml.charAt(cursor.n) !== "<") throw new Error("Expected an element.");
  cursor.n += 1;
  const nameStart = cursor.n;
  while (cursor.n < xml.length && /[A-Za-z0-9:._-]/.test(xml.charAt(cursor.n))) cursor.n += 1;
  const name = xml.slice(nameStart, cursor.n);
  if (!name) throw new Error("Expected an element name.");
  const attrs: Record<string, string> = {};
  while (cursor.n < xml.length) {
    while (cursor.n < xml.length && /\s/.test(xml.charAt(cursor.n))) cursor.n += 1;
    if (xml.startsWith("/>", cursor.n)) {
      cursor.n += 2;
      return { name, attrs, children: [] };
    }
    if (xml.charAt(cursor.n) === ">") {
      cursor.n += 1;
      return { name, attrs, children: parseChildren(xml, cursor, name, depth) };
    }
    const attrStart = cursor.n;
    while (cursor.n < xml.length && /[A-Za-z0-9:._-]/.test(xml.charAt(cursor.n))) cursor.n += 1;
    const attrName = xml.slice(attrStart, cursor.n);
    if (!attrName) throw new Error("Expected an attribute.");
    while (cursor.n < xml.length && /\s/.test(xml.charAt(cursor.n))) cursor.n += 1;
    if (xml.charAt(cursor.n) !== "=") throw new Error("Expected '='.");
    cursor.n += 1;
    while (cursor.n < xml.length && /\s/.test(xml.charAt(cursor.n))) cursor.n += 1;
    const quote = xml.charAt(cursor.n);
    if (quote !== '"' && quote !== "'") throw new Error("Expected a quoted attribute.");
    cursor.n += 1;
    const valueStart = cursor.n;
    while (cursor.n < xml.length && xml.charAt(cursor.n) !== quote) cursor.n += 1;
    if (cursor.n >= xml.length) throw new Error("An attribute value is not closed.");
    attrs[attrName] = decodeEntities(xml.slice(valueStart, cursor.n));
    cursor.n += 1;
  }
  throw new Error("The element is not closed.");
}

function parseChildren(xml: string, cursor: Cursor, name: string, depth: number): (XmlElement | string)[] {
  const children: (XmlElement | string)[] = [];
  while (cursor.n < xml.length) {
    const end = isEndTag(xml, cursor.n, name);
    if (end >= 0) {
      cursor.n = end;
      return children;
    }
    if (xml.startsWith("<![CDATA[", cursor.n)) {
      const close = xml.indexOf("]]>", cursor.n);
      if (close < 0) throw new Error("A CDATA section is not closed.");
      children.push(xml.slice(cursor.n + 9, close));
      cursor.n = close + 3;
      continue;
    }
    if (xml.startsWith("<!--", cursor.n) || xml.startsWith("<?", cursor.n) || xml.startsWith("<!", cursor.n)) {
      skipMisc(xml, cursor);
      continue;
    }
    if (xml.charAt(cursor.n) === "<") {
      children.push(parseElement(xml, cursor, depth + 1));
      continue;
    }
    const start = cursor.n;
    while (cursor.n < xml.length && xml.charAt(cursor.n) !== "<") cursor.n += 1;
    children.push(decodeEntities(xml.slice(start, cursor.n)));
  }
  throw new Error(`The element "${name}" is not closed.`);
}

/** Parse one XML document into its root element. */
export function parseXml(source: string): XmlElement {
  const xml = source.replace(/^\uFEFF/, "");
  const cursor: Cursor = { n: 0 };
  skipMisc(xml, cursor);
  if (cursor.n >= xml.length) throw new Error("The XML is empty.");
  const root = parseElement(xml, cursor, 0);
  skipMisc(xml, cursor);
  if (cursor.n < xml.length) throw new Error("Unexpected trailing XML.");
  return root;
}

/** Write an element tree as XML text, with the standard declaration unless declaration is false. */
export function writeXml(root: XmlElement, declaration = true): string {
  const write = (node: XmlElement | string): string => {
    if (typeof node === "string") return escapeText(node);
    if (!/^[A-Za-z_][A-Za-z0-9:._-]*$/.test(node.name)) throw new Error(`"${node.name}" is not an element name.`);
    let attrs = "";
    for (const [name, value] of Object.entries(node.attrs ?? {})) {
      if (!/^[A-Za-z_][A-Za-z0-9:._-]*$/.test(name)) throw new Error(`"${name}" is not an attribute name.`);
      attrs += ` ${name}="${escapeAttr(String(value))}"`;
    }
    const children = node.children ?? [];
    return children.length === 0 ? `<${node.name}${attrs}/>` : `<${node.name}${attrs}>${children.map(write).join("")}</${node.name}>`;
  };
  return `${declaration ? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' : ""}${write(root)}`;
}

/** Text from XML bytes: UTF-8, or UTF-16 with a byte order mark; a UTF-8 BOM is dropped. */
export function decodeXmlBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  return utf8.charCodeAt(0) === 0xfeff ? utf8.slice(1) : utf8;
}
