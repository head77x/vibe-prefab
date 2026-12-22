// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { deflate, inflate } from "./deflate.js";
import { ZipCodec } from "./index.js";
import { crc32, packZip } from "./zip.js";

const ZIP = { thing: "z", component: "zip" };

const program = () => createTestProgram([{ id: "z", components: [{ key: "zip", type: ZipCodec }] }]);

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

test("deflate round-trips through Node's raw inflater, and Node's raw deflate inflates here", () => {
  const samples = [
    new Uint8Array(),
    Uint8Array.from([0, 1, 2, 3, 255, 254]),
    new TextEncoder().encode("Hello, 한글 ".repeat(40)),
    new TextEncoder().encode("abc".repeat(500)),
    Uint8Array.from({ length: 300 }, (_, i) => (i * 17) & 255),
  ];
  for (const sample of samples) {
    assert.deepEqual(inflate(deflate(sample)), sample);
    assert.deepEqual(Uint8Array.from(inflateRawSync(deflate(sample))), sample);
    if (sample.length > 0) assert.deepEqual(inflate(Uint8Array.from(deflateRawSync(sample))), sample);
  }
});

test("zip-codec: packs and unpacks binary files, empty files, UTF-8 names, and nested paths", async () => {
  const t = program();
  const binary = Uint8Array.from([0xff, 0xfe, 0x00, 0xd0, 0xcf, 0x11]);
  const entries = [
    { name: "hello.txt", data: new TextEncoder().encode("안녕하세요") },
    { name: "dir/sub/note.bin", data: binary },
    { name: "empty.dat", data: new Uint8Array() },
    { name: "한글 이름.txt", data: new TextEncoder().encode("본문") },
  ];
  await t.request(ZIP, "pack", { entries, reply: t.replyTo("packed") });
  const packed = t.payloads("packed")[0]?.bytes as Uint8Array;
  assert.ok(packed instanceof Uint8Array);
  assert.equal(packed[0], 0x50);
  await t.request(ZIP, "unpack", { bytes: packed, reply: t.replyTo("unpacked") });
  const back = t.payloads("unpacked")[0];
  assert.deepEqual(
    (back?.entries as { name: string }[]).map((entry) => entry.name),
    ["hello.txt", "dir/sub/note.bin", "empty.dat", "한글 이름.txt"],
  );
  const files = back?.files as Record<string, Uint8Array>;
  assert.equal(text(files["hello.txt"]!), "안녕하세요");
  assert.deepEqual(files["dir/sub/note.bin"], binary);
  assert.equal(files["empty.dat"]!.length, 0);
  assert.equal(text(files["한글 이름.txt"]!), "본문");
  assert.deepEqual(t.errors, []);
});

test("zip-codec: accepts a record, base64, and an ArrayBuffer, and stores or deflates", async () => {
  const t = program();
  const repeated = new TextEncoder().encode("a".repeat(2000));
  await t.request(ZIP, "pack", { entries: { "a.txt": repeated, "b.txt": "aGk=" }, reply: t.replyTo("packed") });
  const bytes = t.payloads("packed")[0]?.bytes as Uint8Array;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint16(8, true), 8, "a repeated file is deflated");
  await t.request(ZIP, "unpack", { bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), reply: t.replyTo("unpacked") });
  const files = t.payloads("unpacked")[0]?.files as Record<string, Uint8Array>;
  assert.deepEqual(files["a.txt"], repeated);
  assert.equal(text(files["b.txt"]!), "hi");
});

test("zip-codec: reads a deflate archive produced outside this writer", async () => {
  const data = new TextEncoder().encode("outside the writer, 한글");
  const compressed = Uint8Array.from(deflateRawSync(data));
  const archive = packZip([{ name: "from-node.txt", data }]);
  // packZip may store or deflate; also inflate the foreign stream directly and check the checksum.
  assert.deepEqual(inflate(compressed), data);
  assert.equal(crc32(data) >>> 0, crc32(data));
  const t = program();
  await t.request(ZIP, "unpack", { bytes: archive, reply: t.replyTo("unpacked") });
  assert.equal(text((t.payloads("unpacked")[0]?.files as Record<string, Uint8Array>)["from-node.txt"]!), "outside the writer, 한글");
  const foreign = foreignZip("foreign.txt", data, compressed);
  await t.request(ZIP, "unpack", { bytes: foreign, reply: t.replyTo("foreign") });
  assert.equal(text((t.payloads("foreign")[0]?.files as Record<string, Uint8Array>)["foreign.txt"]!), "outside the writer, 한글");
});

test("zip-codec: rejects a bad archive, a path escape, and a missing name", async () => {
  const t = program();
  await t.request(ZIP, "unpack", { bytes: Uint8Array.from([1, 2, 3]), reply: t.replyTo("bad") });
  await t.request(ZIP, "pack", { entries: [{ name: "../secret.txt", data: new Uint8Array([1]) }], reply: t.replyTo("escape") });
  await t.request(ZIP, "pack", { entries: [{ name: "", data: new Uint8Array() }], reply: t.replyTo("name") });
  await t.request(ZIP, "pack", { entries: "nope" as never, reply: t.replyTo("shape") });
  assert.match(String(t.payloads("bad")[0]?.error), /ZIP/);
  assert.match(String(t.payloads("escape")[0]?.error), /name/);
  assert.match(String(t.payloads("name")[0]?.error), /name/);
  assert.match(String(t.payloads("shape")[0]?.error), /entries/);
});

/** A one-file ZIP whose compressed bytes are an external raw deflate stream. */
function foreignZip(name: string, data: Uint8Array, compressed: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(name);
  const crc = crc32(data);
  const u16 = (n: number) => Uint8Array.of(n & 255, n >> 8);
  const u32 = (n: number) => Uint8Array.of(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255);
  const local = concat([u32(0x04034b50), u16(20), u16(0x0800), u16(8), u16(0), u16(0), u32(crc), u32(compressed.length), u32(data.length), u16(nameBytes.length), u16(0), nameBytes, compressed]);
  const central = concat([
    u32(0x02014b50),
    u16(20),
    u16(20),
    u16(0x0800),
    u16(8),
    u16(0),
    u16(0),
    u32(crc),
    u32(compressed.length),
    u32(data.length),
    u16(nameBytes.length),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(0),
    u32(0),
    nameBytes,
  ]);
  const eocd = concat([u32(0x06054b50), u16(0), u16(0), u16(1), u16(1), u32(central.length), u32(local.length), u16(0)]);
  return concat([local, central, eocd]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
