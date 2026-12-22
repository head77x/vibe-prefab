// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { type ByteSource, decodeBytes } from "../../framework/bytes.js";
import type { NewNode, TreeNode } from "../document-tree/index.js";
import { decodeDocx, encodeDocx } from "./ooxml.js";
import { fromTree, toTree } from "./tree.js";

/**
 * Reads and writes Word's .docx format (OOXML WordprocessingML) as a rich-text tree for a document-tree.
 * It works on the package's files, so it pairs with zip-codec: unpack a .docx, decode its files, and load the
 * tree into a document-tree; get the tree, encode it, and pack the files. The tree is the rich-text-editor's
 * (block, table > row > cell, run) plus image nodes, paragraph layout, cell merges and shading, and on the root
 * the page setup, headers, footers, and images. Parts it does not edit (comments, footnotes, themes, custom XML,
 * and the relationships to them) ride on the root and are written again, so a round trip keeps them.
 *
 * @tags file, document
 */
export class OoxmlCodec extends Component {
  /**
   * Turn a .docx package's files into a tree. files is zip-codec's unpack answer: a record of name to bytes,
   * or the list of { name, data }.
   * @replies tree: NewNode - The document, for document-tree's load.
   * @replies error: string - Why it failed.
   */
  decode({ files, reply }: { files: Record<string, ByteSource> | { name: string; data: ByteSource }[]; reply?: Reply }): void {
    const list = Array.isArray(files) ? files : files && typeof files === "object" ? Object.entries(files).map(([name, data]) => ({ name, data })) : null;
    if (!list) return this.reply(reply, { error: "The package needs its files." });
    const map = new Map<string, Uint8Array>();
    for (const entry of list) {
      const data = decodeBytes(entry?.data);
      if (typeof entry?.name !== "string" || !data) return this.reply(reply, { error: "Each file needs a name and bytes." });
      map.set(entry.name, data);
    }
    const result = decodeDocx(map);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { tree: toTree(result.document) });
  }

  /**
   * Turn a tree (document-tree's get, or a listener's onChanged) into a .docx package's files, for zip-codec's pack.
   * @replies files: Record<string, Uint8Array> - The package's files by name.
   * @replies error: string - Why it failed.
   */
  encode({ tree, reply }: { tree: NewNode | TreeNode; reply?: Reply }): void {
    const document = fromTree(tree);
    if (!document) return this.reply(reply, { error: "The tree is not a rich-text document." });
    const result = encodeDocx(document);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { files: Object.fromEntries(result.files) });
  }
}

export default OoxmlCodec;
