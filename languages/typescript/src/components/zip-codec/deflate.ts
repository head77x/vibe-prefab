// SPDX-License-Identifier: Apache-2.0
/**
 * Raw DEFLATE (RFC 1951): inflate of stored, fixed, and dynamic blocks, and a fixed-Huffman writer.
 * ZIP entries use this stream directly (no zlib wrapper). No network and no native addon, so a
 * single HTML file can pack and unpack archives from file://.
 */

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

type Code = { code: number; len: number };

const reverseBits = (code: number, len: number) => {
  let out = 0;
  for (let i = 0; i < len; i++) out = (out << 1) | ((code >> i) & 1);
  return out;
};

function codeMap(lengths: number[]): Code[] {
  const max = lengths.reduce((m, l) => (l > m ? l : m), 0);
  const counts = new Array<number>(max + 1).fill(0);
  for (const len of lengths) if (len) counts[len] = (counts[len] ?? 0) + 1;
  const next = new Array<number>(max + 1).fill(0);
  let code = 0;
  for (let bits = 1; bits <= max; bits++) {
    code = (code + (counts[bits - 1] ?? 0)) << 1;
    next[bits] = code;
  }
  return lengths.map((len) => {
    if (!len) return { code: 0, len: 0 };
    const assigned = next[len] ?? 0;
    next[len] = assigned + 1;
    return { code: assigned, len };
  });
}

/** Lookup table: index is the LSB-first bit pattern, value is (length << 16) | symbol, or -1. */
function buildTable(lengths: number[]): Int32Array {
  const max = lengths.reduce((m, l) => (l > m ? l : m), 0);
  if (max === 0) return new Int32Array();
  const codes = codeMap(lengths);
  const table = new Int32Array(1 << max).fill(-1);
  codes.forEach((entry, sym) => {
    if (!entry.len) return;
    const rev = reverseBits(entry.code, entry.len);
    const step = 1 << entry.len;
    for (let fill = rev; fill < table.length; fill += step) table[fill] = (entry.len << 16) | sym;
  });
  return table;
}

const FIXED_LIT_LENGTHS = Array.from({ length: 288 }, (_, i) => (i <= 143 ? 8 : i <= 255 ? 9 : i <= 279 ? 7 : 8));
const FIXED_DIST_LENGTHS = new Array<number>(32).fill(5);
const FIXED_LIT_TABLE = buildTable(FIXED_LIT_LENGTHS);
const FIXED_DIST_TABLE = buildTable(FIXED_DIST_LENGTHS);
const FIXED_LIT_CODES = codeMap(FIXED_LIT_LENGTHS);
const FIXED_DIST_CODES = codeMap(FIXED_DIST_LENGTHS);

class BitReader {
  #bytes: Uint8Array;
  #pos = 0;
  #bit = 0;

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
  }

  readBits(n: number): number {
    let value = 0;
    for (let i = 0; i < n; i++) {
      if (this.#pos >= this.#bytes.length) throw new Error("Unexpected end of deflate stream.");
      value |= ((this.#bytes[this.#pos]! >> this.#bit) & 1) << i;
      this.#bit++;
      if (this.#bit === 8) {
        this.#bit = 0;
        this.#pos++;
      }
    }
    return value;
  }

  /** Read n bits, filling any bits past the end with 0, then put the cursor back. */
  peekBits(n: number): number {
    const pos = this.#pos;
    const bit = this.#bit;
    let value = 0;
    for (let i = 0; i < n; i++) {
      const available = this.#pos < this.#bytes.length;
      const one = available ? (this.#bytes[this.#pos]! >> this.#bit) & 1 : 0;
      value |= one << i;
      if (available) {
        this.#bit++;
        if (this.#bit === 8) {
          this.#bit = 0;
          this.#pos++;
        }
      }
    }
    this.#pos = pos;
    this.#bit = bit;
    return value;
  }

  align(): void {
    if (this.#bit !== 0) {
      this.#bit = 0;
      this.#pos++;
    }
  }

  readBytes(n: number): Uint8Array {
    this.align();
    if (this.#pos + n > this.#bytes.length) throw new Error("Unexpected end of deflate stream.");
    const out = this.#bytes.subarray(this.#pos, this.#pos + n);
    this.#pos += n;
    return out;
  }
}

class BitWriter {
  #bytes: number[] = [];
  #cur = 0;
  #bit = 0;

  write(value: number, n: number): void {
    for (let i = 0; i < n; i++) {
      if ((value >>> i) & 1) this.#cur |= 1 << this.#bit;
      this.#bit++;
      if (this.#bit === 8) {
        this.#bytes.push(this.#cur);
        this.#cur = 0;
        this.#bit = 0;
      }
    }
  }

  finish(): Uint8Array {
    if (this.#bit) this.#bytes.push(this.#cur);
    return Uint8Array.from(this.#bytes);
  }
}

class OutBuf {
  #buf = new Uint8Array(256);
  #len = 0;

  push(byte: number): void {
    if (this.#len === this.#buf.length) {
      const next = new Uint8Array(this.#buf.length * 2);
      next.set(this.#buf);
      this.#buf = next;
    }
    this.#buf[this.#len++] = byte;
  }

  copyBack(distance: number, length: number): void {
    if (distance <= 0 || distance > this.#len) throw new Error("Invalid deflate distance.");
    for (let i = 0; i < length; i++) this.push(this.#buf[this.#len - distance]!);
  }

  bytes(): Uint8Array {
    return this.#buf.slice(0, this.#len);
  }
}

function decodeSymbol(reader: BitReader, table: Int32Array): number {
  if (table.length === 0) throw new Error("Invalid Huffman table.");
  const max = Math.round(Math.log2(table.length));
  const entry = table[reader.peekBits(max)] ?? -1;
  if (entry < 0) throw new Error("Invalid deflate Huffman code.");
  const len = entry >>> 16;
  reader.readBits(len);
  return entry & 0xffff;
}

function inflateCodes(reader: BitReader, out: OutBuf, lit: Int32Array, dist: Int32Array): void {
  for (;;) {
    const sym = decodeSymbol(reader, lit);
    if (sym < 256) {
      out.push(sym);
      continue;
    }
    if (sym === 256) return;
    const lenIndex = sym - 257;
    const lenBase = LEN_BASE[lenIndex];
    const lenExtra = LEN_EXTRA[lenIndex];
    if (lenBase === undefined || lenExtra === undefined) throw new Error("Invalid deflate length.");
    const length = lenBase + (lenExtra ? reader.readBits(lenExtra) : 0);
    const dsym = decodeSymbol(reader, dist);
    const distBase = DIST_BASE[dsym];
    const distExtra = DIST_EXTRA[dsym];
    if (distBase === undefined || distExtra === undefined) throw new Error("Invalid deflate distance.");
    out.copyBack(distBase + (distExtra ? reader.readBits(distExtra) : 0), length);
  }
}

function readDynamic(reader: BitReader): { lit: Int32Array; dist: Int32Array } {
  const hlit = reader.readBits(5) + 257;
  const hdist = reader.readBits(5) + 1;
  const hclen = reader.readBits(4) + 4;
  const clens = new Array<number>(19).fill(0);
  for (let i = 0; i < hclen; i++) clens[CLEN_ORDER[i]!] = reader.readBits(3);
  const clenTable = buildTable(clens);
  const total = hlit + hdist;
  const lengths = new Array<number>(total).fill(0);
  let n = 0;
  while (n < total) {
    const sym = decodeSymbol(reader, clenTable);
    if (sym < 16) {
      lengths[n++] = sym;
      continue;
    }
    let rep = 0;
    let value = 0;
    if (sym === 16) {
      if (n === 0) throw new Error("Invalid code length repeat.");
      rep = reader.readBits(2) + 3;
      value = lengths[n - 1]!;
    } else if (sym === 17) rep = reader.readBits(3) + 3;
    else if (sym === 18) rep = reader.readBits(7) + 11;
    else throw new Error("Invalid code length symbol.");
    if (n + rep > total) throw new Error("Invalid code length repeat.");
    for (let i = 0; i < rep; i++) lengths[n++] = value;
  }
  return { lit: buildTable(lengths.slice(0, hlit)), dist: buildTable(lengths.slice(hlit)) };
}

/** Inflate a raw DEFLATE stream (ZIP method 8). */
export function inflate(input: Uint8Array): Uint8Array {
  const reader = new BitReader(input);
  const out = new OutBuf();
  for (let guard = 0; guard < 1_000_000; guard++) {
    const final = reader.readBits(1);
    const type = reader.readBits(2);
    if (type === 0) {
      reader.align();
      const len = reader.readBits(16);
      const nlen = reader.readBits(16);
      if ((len ^ 0xffff) !== nlen) throw new Error("Invalid stored block length.");
      for (const byte of reader.readBytes(len)) out.push(byte);
    } else if (type === 1) inflateCodes(reader, out, FIXED_LIT_TABLE, FIXED_DIST_TABLE);
    else if (type === 2) {
      const { lit, dist } = readDynamic(reader);
      inflateCodes(reader, out, lit, dist);
    } else throw new Error("Invalid deflate block.");
    if (final) return out.bytes();
  }
  throw new Error("Deflate stream is too long.");
}

function encodeLength(length: number): { symbol: number; extra: number; bits: number } {
  for (let i = LEN_BASE.length - 1; i >= 0; i--) {
    if (length >= LEN_BASE[i]!) return { symbol: 257 + i, extra: length - LEN_BASE[i]!, bits: LEN_EXTRA[i]! };
  }
  throw new Error("Invalid match length.");
}

function encodeDistance(distance: number): { symbol: number; extra: number; bits: number } {
  for (let i = DIST_BASE.length - 1; i >= 0; i--) {
    if (distance >= DIST_BASE[i]!) return { symbol: i, extra: distance - DIST_BASE[i]!, bits: DIST_EXTRA[i]! };
  }
  throw new Error("Invalid match distance.");
}

function writeCode(writer: BitWriter, code: Code): void {
  writer.write(reverseBits(code.code, code.len), code.len);
}

/**
 * Compress bytes with one fixed-Huffman DEFLATE block (LZ77 matches plus literals).
 * The result is a raw deflate stream a standard inflater accepts.
 */
export function deflate(input: Uint8Array): Uint8Array {
  const writer = new BitWriter();
  writer.write(1, 1);
  writer.write(1, 2);
  const hashHead = new Int32Array(1 << 15).fill(-1);
  const prev = new Int32Array(input.length).fill(-1);
  const hashOf = (i: number) => ((input[i]! << 10) ^ (input[i + 1]! << 5) ^ input[i + 2]!) & 0x7fff;
  let i = 0;
  while (i < input.length) {
    let matchLen = 0;
    let matchDist = 0;
    if (i + 2 < input.length) {
      const hash = hashOf(i);
      let chain = hashHead[hash]!;
      let probes = 0;
      while (chain >= 0 && probes < 64 && i - chain <= 32768) {
        probes++;
        const max = Math.min(258, input.length - i);
        let len = 0;
        while (len < max && input[chain + len] === input[i + len]) len++;
        if (len >= 3 && len > matchLen) {
          matchLen = len;
          matchDist = i - chain;
          if (len >= max) break;
        }
        chain = prev[chain]!;
      }
      prev[i] = hashHead[hash]!;
      hashHead[hash] = i;
    }
    if (matchLen >= 3 && FIXED_LIT_CODES[encodeLength(matchLen).symbol] && FIXED_DIST_CODES[encodeDistance(matchDist).symbol]) {
      const length = encodeLength(matchLen);
      writeCode(writer, FIXED_LIT_CODES[length.symbol]!);
      if (length.bits) writer.write(length.extra, length.bits);
      const distance = encodeDistance(matchDist);
      writeCode(writer, FIXED_DIST_CODES[distance.symbol]!);
      if (distance.bits) writer.write(distance.extra, distance.bits);
      for (let step = 1; step < matchLen && i + step + 2 < input.length; step++) {
        const hash = hashOf(i + step);
        prev[i + step] = hashHead[hash]!;
        hashHead[hash] = i + step;
      }
      i += matchLen;
    } else {
      writeCode(writer, FIXED_LIT_CODES[input[i]!]!);
      i++;
    }
  }
  writeCode(writer, FIXED_LIT_CODES[256]!);
  return writer.finish();
}
