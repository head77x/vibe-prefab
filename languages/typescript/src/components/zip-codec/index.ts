// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { type ByteSource, cleanZipName, decodeBytes, packZip, unpackZip, type ZipFile } from "./zip.js";

export type { ByteSource, ZipFile };

/**
 * Packs and unpacks ZIP archives in pure TypeScript (store and deflate, UTF-8 names).
 * There is no network and no native addon, so a single HTML file can read and write a .docx from file://.
 * Directory markers are skipped on unpack. Entry names stay relative: an absolute path or a ".." segment is rejected.
 *
 * @tags file, zip
 */
export class ZipCodec extends Component {
  /** Largest archive accepted, compressed or uncompressed, in bytes. */
  maxBytes = 64 * 1024 * 1024;

  /**
   * Pack files into a ZIP. entries is a list of { name, data } or a record of name to bytes.
   * Bytes are a Uint8Array, an ArrayBuffer, a list of byte values, or base64.
   * @replies bytes: Uint8Array - The archive.
   * @replies error: string - Why it failed.
   */
  pack({ entries, reply }: { entries: { name: string; data: ByteSource }[] | Record<string, ByteSource>; reply?: Reply }): void {
    const list = Array.isArray(entries) ? entries : entries && typeof entries === "object" ? Object.entries(entries).map(([name, data]) => ({ name, data })) : null;
    if (!list) return this.reply(reply, { error: "The entries must be a list or a record of files." });
    const files: ZipFile[] = [];
    for (const entry of list) {
      const name = cleanZipName(entry?.name);
      if (!name || name.endsWith("/")) return this.reply(reply, { error: "Each file needs a safe relative name." });
      const data = decodeBytes(entry?.data);
      if (!data) return this.reply(reply, { error: `The file "${entry?.name}" needs bytes.` });
      if (data.length > this.maxBytes) return this.reply(reply, { error: `The file "${name}" is larger than ${this.maxBytes} bytes.` });
      files.push({ name, data });
    }
    const bytes = packZip(files);
    if (bytes.length > this.maxBytes) return this.reply(reply, { error: `The archive is larger than ${this.maxBytes} bytes.` });
    this.reply(reply, { bytes });
  }

  /**
   * Unpack a ZIP into files, in archive order.
   * @replies entries: { name: string; data: Uint8Array }[] - The files.
   * @replies files: Record<string, Uint8Array> - The same files by name (a later entry wins on a duplicate name).
   * @replies error: string - Why it failed.
   */
  unpack({ bytes, reply }: { bytes: ByteSource; reply?: Reply }): void {
    const data = decodeBytes(bytes);
    if (!data) return this.reply(reply, { error: "The archive needs bytes." });
    const result = unpackZip(data, this.maxBytes);
    if ("error" in result) return this.reply(reply, { error: result.error });
    const files: Record<string, Uint8Array> = {};
    for (const entry of result.files) files[entry.name] = entry.data;
    this.reply(reply, { entries: result.files, files });
  }
}

export default ZipCodec;
