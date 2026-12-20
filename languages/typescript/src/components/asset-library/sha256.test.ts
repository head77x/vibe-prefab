// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Sha256, sha256Hex } from "./sha256.js";

const node = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

test("sha256: known values, and the same digest however the input is split", () => {
  assert.equal(sha256Hex(new Uint8Array()), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Hex(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  for (const size of [1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_003]) {
    const data = Uint8Array.from({ length: size }, (_, i) => (i * 31 + size) & 255);
    assert.equal(sha256Hex(data), node(data), `${size} bytes`);
    const pieces = new Sha256();
    for (let i = 0; i < size; i += 37) pieces.update(data.subarray(i, i + 37));
    assert.equal(pieces.hex(), node(data), `${size} bytes in pieces`);
  }
});
