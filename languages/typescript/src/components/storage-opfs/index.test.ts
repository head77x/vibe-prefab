// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runStorageConformance } from "../../interfaces/storage.testkit.js";
import { type OpfsDirectoryHandle, type OpfsFileHandle, type OpfsStorageManager, StorageOpfs } from "./index.js";

const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });

/** An in-memory stand-in for the OPFS handles: files keep their bytes; a writable writes on close, like OPFS. */
function fakeOpfs(): OpfsStorageManager {
  const dir = (): OpfsDirectoryHandle => {
    const files = new Map<string, Uint8Array>();
    const dirs = new Map<string, OpfsDirectoryHandle>();
    const fileHandle = (name: string): OpfsFileHandle => ({
      getFile: async () => {
        const bytes = files.get(name);
        if (!bytes) throw notFound();
        return new File([bytes.slice() as Uint8Array<ArrayBuffer>], name);
      },
      createWritable: async ({ keepExistingData = false } = {}) => {
        let data = keepExistingData ? (files.get(name) ?? new Uint8Array()) : new Uint8Array();
        let at = 0;
        return {
          seek: async (position: number) => void (at = position),
          write: async (chunk: Uint8Array | string) => {
            const bytes = typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk;
            const next = new Uint8Array(Math.max(data.length, at + bytes.length));
            next.set(data);
            next.set(bytes, at);
            data = next;
            at += bytes.length;
          },
          close: async () => void files.set(name, data),
        };
      },
    });
    return {
      getDirectoryHandle: async (name, { create = false } = {}) => {
        if (!dirs.has(name)) {
          if (!create) throw notFound();
          dirs.set(name, dir());
        }
        return dirs.get(name) as OpfsDirectoryHandle;
      },
      getFileHandle: async (name, { create = false } = {}) => {
        if (!files.has(name)) {
          if (!create) throw notFound();
          files.set(name, new Uint8Array());
        }
        return fileHandle(name);
      },
      removeEntry: async (name) => {
        if (!files.delete(name)) throw notFound();
      },
      keys: async function* () {
        yield* [...files.keys(), ...dirs.keys()];
      },
    };
  };
  const root = dir();
  let persisted = false;
  return { getDirectory: async () => root, estimate: async () => ({ usage: 400, quota: 1000 }), persisted: async () => persisted, persist: async () => (persisted = true) };
}

runStorageConformance("storage-opfs", StorageOpfs, () => ({ storageManager: fakeOpfs() }));

test("storage-opfs: entries live in its folder, and two components on the same folder share them", async () => {
  const storageManager = fakeOpfs();
  const t = createTestProgram([
    { id: "a", components: [{ key: "storage", type: StorageOpfs, props: { storageManager, directory: "game" } }] },
    { id: "b", components: [{ key: "storage", type: StorageOpfs, props: { storageManager, directory: "game" } }] },
    { id: "c", components: [{ key: "storage", type: StorageOpfs, props: { storageManager, directory: "other" } }] },
  ]);
  await t.request({ thing: "a", component: "storage" }, "writeBytes", { key: "pak", bytes: new Uint8Array([1, 2]) });
  await t.request({ thing: "b", component: "storage" }, "stat", { keys: ["pak"], reply: t.replyTo("b") });
  await t.request({ thing: "c", component: "storage" }, "stat", { keys: ["pak"], reply: t.replyTo("c") });
  assert.deepEqual([t.payloads("b")[0], t.payloads("c")[0]], [{ entries: [{ key: "pak", size: 2 }] }, { entries: [] }]);
  const root = await storageManager.getDirectory();
  await assert.doesNotReject(root.getDirectoryHandle("game"));
});

test("storage-opfs: without OPFS every request answers an error", async () => {
  const t = createTestProgram([{ id: "s", components: [{ key: "storage", type: StorageOpfs }] }]);
  await t.request({ thing: "s", component: "storage" }, "list", { reply: t.replyTo("l") });
  assert.match(String(t.payloads("l")[0]?.error), /OPFS is not available/);
});

test("storage-opfs: space is the quota left, and persist asks the browser to keep the data", async () => {
  const t = createTestProgram([{ id: "s", components: [{ key: "storage", type: StorageOpfs, props: { storageManager: fakeOpfs() } }] }]);
  const S = { thing: "s", component: "storage" };
  await t.request(S, "space", { reply: t.replyTo("before") });
  await t.request(S, "persist", { reply: t.replyTo("persist") });
  await t.request(S, "space", { reply: t.replyTo("after") });
  assert.deepEqual([t.payloads("before")[0], t.payloads("persist")[0], t.payloads("after")[0]], [{ available: 600, persisted: false }, { persisted: true }, { available: 600, persisted: true }]);
});
