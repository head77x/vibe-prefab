// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { type ByteSource, decodeBytes } from "../../framework/bytes.js";
import { decodeBinaryDoc } from "./doc.js";

/**
 * Reads a legacy binary Word document (97–2003, OLE) into a rich-text tree: load it into a document-tree,
 * and a rich-text-editor edits it (save it as .docx with docx-codec, since a .doc is not written back).
 * decodeDoc parses the compound file (header, FAT, mini FAT, and directory), the File Information
 * Block, and the piece table, then answers paragraphs, headings, list items, and tables as tree nodes. UTF-16LE text,
 * including Korean, and CP1252 text are both read. The answer carries sourceFormat "doc" and
 * readOnlySource, because this reader does not write a .doc. An encrypted, truncated, or non-OLE
 * file answers with an error and does not throw. Pure TypeScript, with no network, so a single HTML
 * file can open a .doc from file://.
 *
 * @tags file, document
 */
export class OleDocReader extends Component {
  /** Largest .doc accepted, in bytes. */
  maxBytes = 32 * 1024 * 1024;

  /**
   * Parse a .doc into a rich-text tree. Bytes are a Uint8Array, an ArrayBuffer, a list of byte values, or base64.
   * @replies tree: NewNode - The document, for document-tree's load: block and table > row > cell nodes holding runs.
   * @replies sourceFormat: "doc" - The file was a binary Word document.
   * @replies readOnlySource: true - The binary .doc is not written back.
   * @replies error: string - Why it failed.
   */
  decodeDoc({ bytes, reply }: {
    /** The .doc file. */
    bytes: ByteSource;
    /** Where to send the answer. */
    reply?: Reply;
  }): void {
    try {
      const data = decodeBytes(bytes);
      if (!data) return this.reply(reply, { error: "The document needs bytes." });
      if (data.byteLength > this.maxBytes) return this.reply(reply, { error: "The .doc file is larger than the limit." });
      const result = decodeBinaryDoc(data, this.maxBytes);
      if ("error" in result) return this.reply(reply, { error: result.error });
      this.reply(reply, { tree: result.tree, sourceFormat: "doc", readOnlySource: true });
    } catch {
      this.reply(reply, { error: "This .doc file is truncated or corrupted." });
    }
  }
}

export default OleDocReader;
