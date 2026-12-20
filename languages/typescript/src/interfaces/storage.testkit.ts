// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram } from "../framework/testing.js";

const STORE = { thing: "store", component: "storage" };

/**
 * Shared conformance tests for the storage interface. Every storage component runs this same suite.
 * `props` must give a fresh, empty store each time it is called.
 */
export function runStorageConformance(name: string, type: ComponentClass, props: () => Record<string, unknown> | Promise<Record<string, unknown>>): void {
  const setup = async () => {
    const t = createTestProgram([{ id: "store", components: [{ key: "storage", type, props: await props() }] }]);
    const ask = async (action: string, payload: Record<string, unknown>) => {
      const before = t.received.length;
      await t.request(STORE, action, { ...payload, reply: t.replyTo("answer") });
      return t.received.slice(before).find((r) => r.action === "answer")?.payload;
    };
    return { t, ask };
  };

  test(`${name}: an empty store lists no keys`, async () => {
    const { ask } = await setup();
    assert.deepEqual(await ask("list", {}), { keys: [] });
  });

  test(`${name}: write then read returns the text, and write overwrites`, async () => {
    const { ask } = await setup();
    assert.deepEqual(await ask("write", { key: "a", text: "one" }), { key: "a" });
    await ask("write", { key: "a", text: "two" });
    assert.deepEqual(await ask("read", { keys: ["a"] }), { entries: [{ key: "a", text: "two" }] });
  });

  test(`${name}: list is sorted and filters by prefix`, async () => {
    const { ask } = await setup();
    for (const key of ["b-2", "a-1", "b-1"]) await ask("write", { key, text: key });
    assert.deepEqual(await ask("list", {}), { keys: ["a-1", "b-1", "b-2"] });
    assert.deepEqual(await ask("list", { prefix: "b-" }), { keys: ["b-1", "b-2"] });
  });

  test(`${name}: read keeps the requested order and leaves out missing keys`, async () => {
    const { ask } = await setup();
    await ask("write", { key: "x", text: "X" });
    await ask("write", { key: "y", text: "Y" });
    assert.deepEqual(await ask("read", { keys: ["y", "missing", "x"] }), {
      entries: [
        { key: "y", text: "Y" },
        { key: "x", text: "X" },
      ],
    });
  });

  test(`${name}: remove reports whether an entry existed`, async () => {
    const { ask } = await setup();
    await ask("write", { key: "a", text: "hello" });
    assert.deepEqual(await ask("remove", { key: "a" }), { removed: true });
    assert.deepEqual(await ask("remove", { key: "a" }), { removed: false });
  });

  test(`${name}: keeps unicode and multi-line text unchanged`, async () => {
    const { ask } = await setup();
    const text = "# 제목\n\n본문 ✓\r\nline";
    await ask("write", { key: "u", text });
    assert.deepEqual(await ask("read", { keys: ["u"] }), { entries: [{ key: "u", text }] });
  });

  test(`${name}: invalid keys answer with an error`, async () => {
    const { t, ask } = await setup();
    for (const key of ["", "../escape", ".hidden", "a/b"]) {
      assert.match(String((await ask("write", { key, text: "x" }))?.error), /Invalid storage key/);
      assert.match(String((await ask("read", { keys: [key] }))?.error), /Invalid storage key/);
      assert.match(String((await ask("remove", { key }))?.error), /Invalid storage key/);
    }
    assert.deepEqual(t.errors, []);
  });

  const bytes = (...values: number[]) => new Uint8Array(values);
  const asArray = (value: unknown) => [...(value as Uint8Array)];

  test(`${name}: writeBytes replaces, append adds to the end, and readBytes reads ranges`, async () => {
    const { ask } = await setup();
    assert.deepEqual(await ask("writeBytes", { key: "pak", bytes: bytes(9, 9) }), { key: "pak", size: 2 });
    assert.deepEqual(await ask("writeBytes", { key: "pak", bytes: bytes(0, 1, 2) }), { key: "pak", size: 3 });
    assert.deepEqual(await ask("writeBytes", { key: "pak", bytes: bytes(3, 4), append: true }), { key: "pak", size: 5 });
    assert.deepEqual(await ask("writeBytes", { key: "pak", bytes: bytes(5), append: true }), { key: "pak", size: 6 });
    const whole = await ask("readBytes", { key: "pak" });
    assert.deepEqual([asArray(whole?.bytes), whole?.size], [[0, 1, 2, 3, 4, 5], 6]);
    assert.ok(whole?.bytes instanceof Uint8Array, "bytes come back as a Uint8Array");
    assert.deepEqual(asArray((await ask("readBytes", { key: "pak", offset: 2, length: 3 }))?.bytes), [2, 3, 4]);
    assert.deepEqual(asArray((await ask("readBytes", { key: "pak", offset: 4, length: 100 }))?.bytes), [4, 5], "a range past the end is cut short");
    assert.deepEqual(asArray((await ask("readBytes", { key: "pak", offset: 99 }))?.bytes), []);
    assert.deepEqual(await ask("list", {}), { keys: ["pak"] });
  });

  test(`${name}: append to a missing entry starts it; stat gives sizes and leaves out missing keys`, async () => {
    const { ask } = await setup();
    assert.deepEqual(await ask("writeBytes", { key: "new", bytes: bytes(7, 8), append: true }), { key: "new", size: 2 });
    await ask("write", { key: "txt", text: "한" });
    assert.deepEqual(await ask("stat", { keys: ["txt", "missing", "new"] }), { entries: [{ key: "txt", size: 3 }, { key: "new", size: 2 }] });
  });

  test(`${name}: text and bytes are two views of the same entry`, async () => {
    const { ask } = await setup();
    await ask("write", { key: "t", text: "hé" });
    assert.deepEqual(asArray((await ask("readBytes", { key: "t" }))?.bytes), [104, 195, 169]);
    await ask("writeBytes", { key: "t", bytes: new TextEncoder().encode("!"), append: true });
    assert.deepEqual(await ask("read", { keys: ["t"] }), { entries: [{ key: "t", text: "hé!" }] });
    await ask("write", { key: "t", text: "x" });
    assert.deepEqual(await ask("stat", { keys: ["t"] }), { entries: [{ key: "t", size: 1 }] }, "write replaces bytes too");
  });

  test(`${name}: a large entry written in chunks reads back whole and across chunk boundaries`, async () => {
    const { ask } = await setup();
    const chunk = (n: number) => Uint8Array.from({ length: 100_000 }, (_, i) => (i + n) % 251);
    for (let n = 0; n < 3; n++) await ask("writeBytes", { key: "big", bytes: chunk(n), append: true });
    const all = await ask("readBytes", { key: "big", offset: 99_998, length: 4 });
    assert.deepEqual([asArray(all?.bytes), all?.size], [[99_998 % 251, 99_999 % 251, 1, 2], 300_000]);
    const blob = (await ask("blob", { key: "big", type: "application/octet-stream" }))?.blob as Blob;
    assert.equal(blob.size, 300_000);
    assert.equal(blob.type, "application/octet-stream");
    const back = new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual([back[0], back[100_000], back[299_999]], [0, 1, (99_999 + 2) % 251]);
  });

  test(`${name}: blob answers the entry; remove removes bytes entries too`, async () => {
    const { ask } = await setup();
    await ask("writeBytes", { key: "b", bytes: bytes(65, 66) });
    const blob = (await ask("blob", { key: "b" }))?.blob as Blob;
    assert.equal(await blob.text(), "AB");
    assert.deepEqual(await ask("remove", { key: "b" }), { removed: true });
    assert.deepEqual(await ask("stat", { keys: ["b"] }), { entries: [] });
    assert.match(String((await ask("readBytes", { key: "b" }))?.error), /No storage entry/);
    assert.match(String((await ask("blob", { key: "b" }))?.error), /No storage entry/);
  });

  test(`${name}: bad byte requests answer with an error`, async () => {
    const { t, ask } = await setup();
    assert.match(String((await ask("writeBytes", { key: "../x", bytes: bytes(1) }))?.error), /Invalid storage key/);
    assert.match(String((await ask("writeBytes", { key: "x", bytes: [1, 2] }))?.error), /Uint8Array/);
    assert.match(String((await ask("readBytes", { key: "a/b" }))?.error), /Invalid storage key/);
    assert.match(String((await ask("readBytes", { key: "x", offset: -1 }))?.error), /offset/);
    assert.match(String((await ask("readBytes", { key: "x", length: 1.5 }))?.error), /length/);
    assert.match(String((await ask("stat", { keys: [".h"] }))?.error), /Invalid storage key/);
    assert.match(String((await ask("blob", { key: "" }))?.error), /Invalid storage key/);
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: space and persist answer what the store knows`, async () => {
    const { t, ask } = await setup();
    const space = await ask("space", {});
    assert.ok(space?.available === null || (typeof space?.available === "number" && space.available >= 0), `available: ${String(space?.available)}`);
    assert.equal(typeof space?.persisted, "boolean");
    assert.equal(typeof (await ask("persist", {}))?.persisted, "boolean");
    assert.deepEqual(t.errors, []);
  });
}
