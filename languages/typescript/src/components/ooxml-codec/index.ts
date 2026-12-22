// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { type ByteSource, decodeBytes } from "../../framework/bytes.js";
import type { RichDocument } from "../rich-text-editor/model.js";
import { decodeDocx, encodeDocx } from "./ooxml.js";

export type { RichDocument };

/**
 * Reads and writes a .docx (OOXML WordprocessingML) as a rich-text document.
 * decodeDocx unpacks the ZIP and parses word/document.xml, styles, numbering, headers, footers,
 * and media into paragraphs, headings, lists, tables, images, and page setup. encodeDocx writes
 * that document back to a .docx. Parts this codec does not edit (comments, footnotes, themes,
 * custom XML, and the relationships that point at them) stay in preservedParts and are written
 * again, so a round trip keeps them. There is no network and no native addon, so a single HTML
 * file can open and save a .docx from file://.
 *
 * @tags file, document
 */
export class OoxmlCodec extends Component {
  /** Largest .docx accepted, compressed or uncompressed, in bytes. */
  maxBytes = 64 * 1024 * 1024;

  /**
   * Parse a .docx into a rich-text document. Bytes are a Uint8Array, an ArrayBuffer, a list of byte values, or base64.
   * @replies document: RichDocument - Paragraphs, headings, lists, tables, images, headers, footers, page setup, and preserved parts.
   * @replies error: string - Why it failed.
   */
  decodeDocx({ bytes, reply }: { bytes: ByteSource; reply?: Reply }): void {
    const data = decodeBytes(bytes);
    if (!data) return this.reply(reply, { error: "The document needs bytes." });
    const result = decodeDocx(data, this.maxBytes);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { document: result.document });
  }

  /**
   * Serialize a rich-text document into a .docx package.
   * @replies bytes: Uint8Array - The .docx file.
   * @replies error: string - Why it failed.
   */
  encodeDocx({ document, reply }: { document: RichDocument; reply?: Reply }): void {
    if (!document || typeof document !== "object") return this.reply(reply, { error: "The document is not a rich-text snapshot." });
    const result = encodeDocx(document, this.maxBytes);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { bytes: result.bytes });
  }
}

export default OoxmlCodec;
