// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { type ByteSource, decodeBytes } from "../../framework/bytes.js";
import { type OoxmlPackage, readPackage, writePackage } from "./package.js";

export type { OoxmlPackage };

/**
 * The Open Packaging Conventions that .docx, .xlsx, and .pptx share: read turns a package's files (from
 * zip-codec's unpack) into parts with content types and relationships with full part names, and write turns
 * them back into files (for zip-codec's pack), writing [Content_Types].xml and every _rels/*.rels.
 * Format codecs such as docx-codec work on the parts and relationships and never on these bookkeeping files.
 *
 * @tags file, document, office
 */
export class OoxmlPackageCodec extends Component {
  /**
   * Read a package from its files: zip-codec's unpack answer (files, a record of name to bytes, or entries, a list of { name, data }).
   * @replies package: OoxmlPackage - { parts: { name: { contentType, data } }, rels: { source: [{ id, type, target, external? }] } }; source "" is the package.
   * @replies error: string - Why it is not a package.
   */
  read({ files, reply }: { files: Record<string, ByteSource> | { name: string; data: ByteSource }[]; reply?: Reply }): void {
    const list = Array.isArray(files) ? files : files && typeof files === "object" ? Object.entries(files).map(([name, data]) => ({ name, data })) : null;
    if (!list) return this.reply(reply, { error: "Give the package's files." });
    const map = new Map<string, Uint8Array>();
    for (const entry of list) {
      const data = decodeBytes(entry?.data);
      if (typeof entry?.name !== "string" || !data) return this.reply(reply, { error: "Each file needs a name and bytes." });
      map.set(entry.name, data);
    }
    const result = readPackage(map);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { package: result.package });
  }

  /**
   * Write a package as files, for zip-codec's pack.
   * @replies files: Record<string, Uint8Array> - Every file of the package by name.
   * @replies error: string - Why it could not be written.
   */
  write({ package: pkg, reply }: { package: OoxmlPackage; reply?: Reply }): void {
    if (!pkg || typeof pkg !== "object" || typeof pkg.parts !== "object") return this.reply(reply, { error: "Give a package: { parts, rels }." });
    const result = writePackage(pkg);
    if ("error" in result) return this.reply(reply, { error: result.error });
    this.reply(reply, { files: Object.fromEntries(result.files) });
  }
}

export default OoxmlPackageCodec;
