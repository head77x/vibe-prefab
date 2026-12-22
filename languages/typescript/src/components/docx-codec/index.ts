// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import type { NewNode, TreeNode } from "../document-tree/index.js";
import type { OoxmlPackage } from "../ooxml-package/package.js";
import { decodeDocx, encodeDocx } from "./docx.js";

/**
 * Word's .docx (WordprocessingML) to the rich-text tree that document-tree holds and rich-text-editor edits,
 * and back. It works on an ooxml-package package: open a .docx with zip-codec unpack → ooxml-package read →
 * decode → document-tree load, and save with document-tree get → encode → ooxml-package write → zip-codec pack.
 * The tree has paragraphs, headings, lists, tables with merges and shading, pictures, paragraph layout, page
 * setup, and header and footer nodes. Give encode the package the document came from, and its other parts
 * (comments, footnotes, themes, properties) are kept.
 *
 * @tags file, document, office
 */
export class DocxCodec extends Component {
  /**
   * A .docx package (ooxml-package's read answer) as the rich-text tree.
   * @replies tree: NewNode - The document, for document-tree's load.
   * @replies error: string - Why it is not a Word document.
   */
  decode({ package: pkg, reply }: { package: OoxmlPackage; reply?: Reply }): void {
    if (!pkg || typeof pkg !== "object" || typeof pkg.parts !== "object") return this.reply(reply, { error: "Give the package from ooxml-package's read." });
    const result = decodeDocx(pkg);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { tree: result.tree });
  }

  /**
   * The rich-text tree (document-tree's get, or a listener's onChanged) as a .docx package for ooxml-package's write.
   * package, when given, is the one the document was opened from: its parts that Word text does not use are kept.
   * @replies package: OoxmlPackage - The .docx as parts and relationships.
   * @replies error: string - Why it could not be written.
   */
  encode({ tree, package: base, reply }: { tree: NewNode | TreeNode; package?: OoxmlPackage; reply?: Reply }): void {
    const result = encodeDocx(tree, base && typeof base === "object" && typeof base.parts === "object" ? base : undefined);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { package: result.package });
  }
}

export default DocxCodec;
