// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { type ByteSource, decodeBytes } from "../../framework/bytes.js";
import { decodeXmlBytes, parseXml, writeXml, type XmlElement } from "./xml.js";

export type { XmlElement };

/**
 * Reads and writes XML as a small element tree: { name, attrs, children }, where a child is an element or a
 * text string. Names and attributes keep their prefixes (w:p, w:val). Entities and CDATA are read; DTDs are
 * skipped and never fetched. Pure TypeScript, so it works the same in the browser, in Node, and from file://.
 *
 * @tags file, xml
 */
export class XmlCodec extends Component {
  /** Largest XML text accepted, in characters. */
  maxLength = 32 * 1024 * 1024;

  /**
   * Parse XML: give text, or bytes (UTF-8, or UTF-16 with a byte order mark).
   * @replies root: XmlElement - The document element.
   * @replies error: string - Why it could not be read.
   */
  parse({ text, bytes, reply }: { text?: string; bytes?: ByteSource; reply?: Reply }): void {
    let source = text;
    if (source === undefined && bytes !== undefined) {
      const data = decodeBytes(bytes);
      if (!data) return this.reply(reply, { error: "bytes must be bytes." });
      source = decodeXmlBytes(data);
    }
    if (typeof source !== "string") return this.reply(reply, { error: "Give the XML as text or bytes." });
    if (source.length > this.maxLength) return this.reply(reply, { error: `The XML is longer than ${this.maxLength} characters.` });
    try {
      this.reply(reply, { root: parseXml(source) });
    } catch (error) {
      this.reply(reply, { error: error instanceof Error ? error.message : String(error) });
    }
  }

  /**
   * Write an element tree as XML text, with the XML declaration unless declaration is false.
   * @replies text: string - The XML.
   * @replies error: string - Why it could not be written (a bad element or attribute name).
   */
  write({ root, declaration = true, reply }: { root: XmlElement; declaration?: boolean; reply?: Reply }): void {
    if (!root || typeof root !== "object" || typeof root.name !== "string") return this.reply(reply, { error: "root must be an element." });
    try {
      this.reply(reply, { text: writeXml(root, declaration) });
    } catch (error) {
      this.reply(reply, { error: error instanceof Error ? error.message : String(error) });
    }
  }
}

export default XmlCodec;
