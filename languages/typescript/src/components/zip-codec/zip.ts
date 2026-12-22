// SPDX-License-Identifier: Apache-2.0
import { type ByteSource, decodeBytes } from "../../framework/bytes.js";
import { deflate, inflate } from "./deflate.js";

export type { ByteSource };
export { decodeBytes };

export type ZipFile = { name: string; data: Uint8Array };

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const UTF8 = 0x0800;
const MADE = 20;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const u16 = (value: number) => {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
};

const u32 = (value: number) => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
  return bytes;
};

const readU16 = (bytes: Uint8Array, offset: number) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(offset, true);
const readU32 = (bytes: Uint8Array, offset: number) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);

/** A zip name: forward slashes, no absolute path, no "." or ".." segments. A trailing slash is a directory. */
export function cleanZipName(name: string): string | null {
  if (typeof name !== "string" || name.includes("\0")) return null;
  const normalized = name.replace(/\\/g, "/").replace(/^\.\/+/, "");
  if (!normalized || normalized.startsWith("/")) return null;
  const directory = normalized.endsWith("/");
  const parts = normalized.split("/");
  if (directory) parts.pop();
  if (parts.length === 0 || parts.some((part) => part === "" || part === "." || part === "..")) return null;
  return directory ? `${parts.join("/")}/` : parts.join("/");
}

function compress(data: Uint8Array): { method: number; data: Uint8Array } {
  if (data.length === 0) return { method: 0, data };
  const compressed = deflate(data);
  if (compressed.length >= data.length) return { method: 0, data };
  return { method: 8, data: compressed };
}

/** Pack files into a ZIP archive (store or deflate, UTF-8 names). */
export function packZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const { method, data } = compress(file.data);
    const crc = crc32(file.data);
    const local = concat([
      u32(SIG_LOCAL),
      u16(MADE),
      u16(UTF8),
      u16(method),
      u16(0),
      u16(DOS_DATE),
      u32(crc),
      u32(data.length),
      u32(file.data.length),
      u16(name.length),
      u16(0),
      name,
      data,
    ]);
    locals.push(local);
    centrals.push(
      concat([
        u32(SIG_CENTRAL),
        u16(MADE),
        u16(MADE),
        u16(UTF8),
        u16(method),
        u16(0),
        u16(DOS_DATE),
        u32(crc),
        u32(data.length),
        u32(file.data.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name,
      ]),
    );
    offset += local.length;
  }
  const central = concat(centrals);
  const eocd = concat([u32(SIG_EOCD), u16(0), u16(0), u16(files.length), u16(files.length), u32(central.length), u32(offset), u16(0)]);
  return concat([...locals, central, eocd]);
}

function findEocd(bytes: Uint8Array): number {
  const min = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (readU32(bytes, i) !== SIG_EOCD) continue;
    if (i + 22 + readU16(bytes, i + 20) === bytes.length) return i;
  }
  return -1;
}

/** Unpack a ZIP archive. Directory entries are skipped. Names that escape the archive are an error. */
export function unpackZip(bytes: Uint8Array, maxBytes: number): { files: ZipFile[] } | { error: string } {
  if (bytes.length > maxBytes) return { error: `The archive is larger than ${maxBytes} bytes.` };
  if (bytes.length < 22) return { error: "The archive is not a ZIP file." };
  const eocd = findEocd(bytes);
  if (eocd < 0) return { error: "The archive is not a ZIP file." };
  const count = readU16(bytes, eocd + 10);
  const centralSize = readU32(bytes, eocd + 12);
  const centralOffset = readU32(bytes, eocd + 16);
  if (centralOffset > bytes.length || centralSize > bytes.length - centralOffset) return { error: "The archive's directory is truncated." };
  const decoder = new TextDecoder();
  const files: ZipFile[] = [];
  let cursor = centralOffset;
  const end = centralOffset + centralSize;
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (cursor + 46 > end || readU32(bytes, cursor) !== SIG_CENTRAL) return { error: "The archive's directory is truncated." };
    const flags = readU16(bytes, cursor + 8);
    const method = readU16(bytes, cursor + 10);
    const crc = readU32(bytes, cursor + 16);
    const compressedSize = readU32(bytes, cursor + 20);
    const size = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    const localOffset = readU32(bytes, cursor + 42);
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
    cursor += 46 + nameLength + extraLength + commentLength;
    if (cursor > end) return { error: "The archive's directory is truncated." };
    if (flags & 0x1) return { error: "Encrypted ZIP entries are not supported." };
    if (compressedSize === 0xffffffff || size === 0xffffffff) return { error: "ZIP64 archives are not supported." };
    const rawName = flags & UTF8 ? decoder.decode(nameBytes) : decoder.decode(nameBytes);
    const name = cleanZipName(rawName);
    if (!name) return { error: `The entry name "${rawName}" is not a safe path.` };
    if (name.endsWith("/")) continue;
    if (localOffset + 30 > bytes.length) return { error: "An entry is truncated." };
    const localName = readU16(bytes, localOffset + 26);
    const localExtra = readU16(bytes, localOffset + 28);
    const dataOffset = localOffset + 30 + localName + localExtra;
    if (dataOffset + compressedSize > bytes.length) return { error: "An entry is truncated." };
    const compressed = bytes.subarray(dataOffset, dataOffset + compressedSize);
    let data: Uint8Array;
    try {
      if (method === 0) data = new Uint8Array(compressed);
      else if (method === 8) data = inflate(compressed);
      else return { error: `ZIP method ${method} is not supported.` };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "The entry could not be inflated." };
    }
    if (data.length !== size) return { error: `The entry "${name}" has the wrong size.` };
    if (crc32(data) !== crc) return { error: `The entry "${name}" failed its checksum.` };
    total += data.length;
    if (total > maxBytes) return { error: `The archive unpacks to more than ${maxBytes} bytes.` };
    files.push({ name, data });
  }
  return { files };
}
