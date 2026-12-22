// SPDX-License-Identifier: Apache-2.0
// MS-CFB reader: header, DIFAT, FAT, mini FAT, and directory. No writes, no network.

const SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const FREE = 0xffffffff;
const END = 0xfffffffe;
const STREAMS = new Set(["WordDocument", "0Table", "1Table", "Data"]);

const CORRUPT = "This .doc file is truncated or corrupted.";

export function readU16(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 2 > bytes.length) return null;
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

export function readU32(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  return (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>> 0;
}

export function isOleSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && SIG.every((byte, index) => bytes[index] === byte);
}

/** Pull WordDocument, 0Table, 1Table, and Data out of a compound file. Other streams are ignored. */
export function readCompoundStreams(bytes: Uint8Array, maxBytes: number): { streams: Map<string, Uint8Array> } | { error: string } {
  if (!isOleSignature(bytes)) return { error: "This file is not an OLE Compound File." };
  if (bytes.length < 512) return { error: CORRUPT };
  const order = readU16(bytes, 0x1c);
  const major = readU16(bytes, 0x1a);
  const shift = readU16(bytes, 0x1e);
  const miniShift = readU16(bytes, 0x20);
  if (order !== 0xfffe || major === null || shift === null || miniShift === null) return { error: CORRUPT };
  if (!((major === 3 && shift === 9) || (major === 4 && shift === 12))) return { error: CORRUPT };
  if (miniShift < 4 || miniShift > 12) return { error: CORRUPT };

  const sectorSize = 1 << shift;
  const miniSize = 1 << miniShift;
  const numFat = readU32(bytes, 0x2c);
  const dirStart = readU32(bytes, 0x30);
  const cutoff = readU32(bytes, 0x38);
  const miniFatStart = readU32(bytes, 0x3c);
  const numMiniFat = readU32(bytes, 0x40);
  if (numFat === null || dirStart === null || cutoff === null || miniFatStart === null || numMiniFat === null) return { error: CORRUPT };
  if (numFat === 0 || numFat > 1_000_000 || numMiniFat > 1_000_000) return { error: CORRUPT };

  const fatSectors = readFatSectors(bytes, sectorSize, numFat);
  if (!fatSectors) return { error: CORRUPT };
  const fat = readFat(bytes, fatSectors, sectorSize);
  if (!fat) return { error: CORRUPT };

  const directory = readChain(bytes, dirStart, fat, sectorSize, maxBytes);
  if (!directory || directory.length < 128) return { error: CORRUPT };
  const entries = parseDirectory(directory, major);
  const root = entries.find((entry) => entry.type === 5);
  const streams = new Map<string, Uint8Array>();
  let miniStream: Uint8Array | null = null;
  let miniFat: Uint32Array | null = null;

  for (const entry of entries) {
    if (entry.type !== 2 || !STREAMS.has(entry.name) || streams.has(entry.name)) continue;
    if (entry.size > maxBytes) return { error: CORRUPT };
    if (entry.size === 0) {
      streams.set(entry.name, new Uint8Array());
      continue;
    }
    const useMini = entry.size < cutoff;
    let data: Uint8Array | null;
    if (useMini) {
      if (!root) return { error: CORRUPT };
      if (!miniFat) {
        if (numMiniFat === 0 || isEnd(miniFatStart)) return { error: CORRUPT };
        const raw = readCountedSectors(bytes, miniFatStart, numMiniFat, fat, sectorSize);
        if (!raw) return { error: CORRUPT };
        miniFat = new Uint32Array(raw.length / 4);
        for (let i = 0; i < miniFat.length; i++) miniFat[i] = readU32(raw, i * 4)!;
      }
      if (!miniStream) {
        if (root.size > maxBytes) return { error: CORRUPT };
        miniStream = root.size === 0 ? new Uint8Array() : readSized(bytes, root.start, root.size, fat, sectorSize);
        if (!miniStream) return { error: CORRUPT };
      }
      data = readMini(miniStream, entry.start, entry.size, miniFat, miniSize);
    } else {
      data = readSized(bytes, entry.start, entry.size, fat, sectorSize);
    }
    if (!data) return { error: CORRUPT };
    streams.set(entry.name, data);
  }
  return { streams };
}

function isEnd(sector: number): boolean {
  return sector >= 0xfffffff0;
}

function readFatSectors(bytes: Uint8Array, sectorSize: number, numFat: number): number[] | null {
  const list: number[] = [];
  for (let i = 0; i < 109 && list.length < numFat; i++) {
    const value = readU32(bytes, 0x4c + i * 4);
    if (value === null) return null;
    if (value === FREE) break;
    list.push(value);
  }
  let next = readU32(bytes, 0x44);
  let guard = readU32(bytes, 0x48);
  if (next === null || guard === null) return null;
  const seen = new Set<number>();
  while (!isEnd(next) && guard > 0 && list.length < numFat) {
    if (seen.has(next)) return null;
    seen.add(next);
    const offset = (next + 1) * sectorSize;
    if (offset + sectorSize > bytes.length) return null;
    const count = sectorSize / 4 - 1;
    for (let i = 0; i < count && list.length < numFat; i++) {
      const value = readU32(bytes, offset + i * 4);
      if (value === null) return null;
      if (value === FREE) break;
      list.push(value);
    }
    const linked = readU32(bytes, offset + count * 4);
    if (linked === null) return null;
    next = linked;
    guard--;
  }
  return list.length >= numFat ? list.slice(0, numFat) : null;
}

function readFat(bytes: Uint8Array, sectors: number[], sectorSize: number): Uint32Array | null {
  const per = sectorSize / 4;
  const fat = new Uint32Array(sectors.length * per);
  for (let s = 0; s < sectors.length; s++) {
    const offset = (sectors[s]! + 1) * sectorSize;
    if (offset + sectorSize > bytes.length) return null;
    for (let i = 0; i < per; i++) fat[s * per + i] = readU32(bytes, offset + i * 4)!;
  }
  return fat;
}

function readChain(bytes: Uint8Array, start: number, fat: Uint32Array, sectorSize: number, maxBytes: number): Uint8Array | null {
  if (isEnd(start)) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let sector = start;
  const seen = new Set<number>();
  while (!isEnd(sector)) {
    if (sector === FREE || seen.has(sector) || sector >= fat.length) return null;
    seen.add(sector);
    const offset = (sector + 1) * sectorSize;
    if (offset + sectorSize > bytes.length) return null;
    chunks.push(bytes.slice(offset, offset + sectorSize));
    total += sectorSize;
    if (total > maxBytes) return null;
    sector = fat[sector]!;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

function readCountedSectors(bytes: Uint8Array, start: number, count: number, fat: Uint32Array, sectorSize: number): Uint8Array | null {
  const out = new Uint8Array(count * sectorSize);
  let sector = start;
  const seen = new Set<number>();
  for (let index = 0; index < count; index++) {
    if (isEnd(sector) || seen.has(sector) || sector >= fat.length) return null;
    seen.add(sector);
    const offset = (sector + 1) * sectorSize;
    if (offset + sectorSize > bytes.length) return null;
    out.set(bytes.subarray(offset, offset + sectorSize), index * sectorSize);
    sector = fat[sector]!;
  }
  return out;
}

function readSized(bytes: Uint8Array, start: number, size: number, fat: Uint32Array, sectorSize: number): Uint8Array | null {
  if (size === 0) return new Uint8Array();
  if (isEnd(start)) return null;
  const out = new Uint8Array(size);
  let filled = 0;
  let sector = start;
  const seen = new Set<number>();
  while (filled < size) {
    if (isEnd(sector) || seen.has(sector) || sector >= fat.length) return null;
    seen.add(sector);
    const offset = (sector + 1) * sectorSize;
    if (offset + sectorSize > bytes.length) return null;
    const take = Math.min(sectorSize, size - filled);
    out.set(bytes.subarray(offset, offset + take), filled);
    filled += take;
    sector = fat[sector]!;
  }
  return out;
}

function readMini(miniStream: Uint8Array, start: number, size: number, miniFat: Uint32Array, miniSize: number): Uint8Array | null {
  if (isEnd(start)) return null;
  const out = new Uint8Array(size);
  let filled = 0;
  let sector = start;
  const seen = new Set<number>();
  while (filled < size) {
    if (isEnd(sector) || seen.has(sector) || sector >= miniFat.length) return null;
    seen.add(sector);
    const offset = sector * miniSize;
    const take = Math.min(miniSize, size - filled);
    if (offset + take > miniStream.length) return null;
    out.set(miniStream.subarray(offset, offset + take), filled);
    filled += take;
    sector = miniFat[sector]!;
  }
  return out;
}

type DirEntry = { name: string; type: number; start: number; size: number };

function parseDirectory(dir: Uint8Array, version: number): DirEntry[] {
  const entries: DirEntry[] = [];
  for (let offset = 0; offset + 128 <= dir.length; offset += 128) {
    const type = dir[offset + 66]!;
    if (type !== 1 && type !== 2 && type !== 5) continue;
    const nameLen = dir[offset + 64]! | (dir[offset + 65]! << 8);
    if (nameLen < 2 || nameLen > 64 || nameLen % 2 !== 0) continue;
    const chars = nameLen / 2 - 1;
    let name = "";
    for (let i = 0; i < chars; i++) name += String.fromCharCode(dir[offset + i * 2]! | (dir[offset + i * 2 + 1]! << 8));
    const start = readU32(dir, offset + 116);
    const sizeLo = readU32(dir, offset + 120);
    const sizeHi = readU32(dir, offset + 124);
    if (start === null || sizeLo === null || sizeHi === null) continue;
    const size = version === 4 ? sizeHi * 0x100000000 + sizeLo : sizeLo;
    if (!Number.isSafeInteger(size) || size < 0) continue;
    entries.push({ name, type, start, size });
  }
  return entries;
}
