// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runStorageConformance } from "../../interfaces/storage.testkit.js";
import { type AppendAnswer, type AppendWorker, APPEND_WORKER_SOURCE } from "./append-worker.js";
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

/**
 * Runs the real Worker source against the fake OPFS, with sync access handles made from the same files.
 * room: how many bytes the disk takes in all; handles: false plays a browser without sync access handles.
 */
function fakeWorker(storageManager: OpfsStorageManager, { room = Number.POSITIVE_INFINITY, handles = true } = {}) {
  const started: AppendWorker[] = [];
  const startWorker = (): AppendWorker => {
    const wrap = async (dir: OpfsDirectoryHandle): Promise<unknown> => ({
      getDirectoryHandle: async (name: string, o?: { create?: boolean }) => wrap(await dir.getDirectoryHandle(name, o)),
      getFileHandle: async (name: string, o?: { create?: boolean }) => {
        const file = await dir.getFileHandle(name, o);
        if (!handles) return {};
        return {
          createSyncAccessHandle: async () => {
            let data = new Uint8Array(await (await file.getFile()).arrayBuffer());
            let saving = Promise.resolve();
            return {
              getSize: () => data.length,
              truncate: (n: number) => void (data = data.slice(0, n)),
              write: (bytes: Uint8Array, { at }: { at: number }) => {
                const n = Math.max(0, Math.min(bytes.length, room - at));
                const next = new Uint8Array(Math.max(data.length, at + n));
                next.set(data);
                next.set(bytes.subarray(0, n), at);
                data = next;
                return n;
              },
              flush: () => {
                const now = data;
                saving = saving.then(async () => {
                  const out = await file.createWritable();
                  await out.write(now);
                  await out.close();
                });
              },
              close: () => undefined,
              saved: () => saving,
            };
          },
        };
      },
    });
    const worker: AppendWorker = { onmessage: null, onerror: null, terminate: () => undefined, postMessage: (data) => scope.onmessage?.({ data }) };
    const scope: { onmessage: ((e: { data: unknown }) => void) | null } = { onmessage: null };
    const answer = (data: AppendAnswer) => setTimeout(() => worker.onmessage?.({ data }), 1);
    const run = new Function("scope", "navigator", "postMessage", `${APPEND_WORKER_SOURCE.replace("onmessage =", "scope.onmessage =")}`);
    run(scope, { storage: { getDirectory: async () => wrap(await storageManager.getDirectory()) } }, answer);
    started.push(worker);
    return worker;
  };
  return { startWorker, started };
}

runStorageConformance("storage-opfs (written through its Worker)", StorageOpfs, () => {
  const storageManager = fakeOpfs();
  return { storageManager, startWorker: fakeWorker(storageManager).startWorker };
});

runStorageConformance("storage-opfs (Workers without sync access handles)", StorageOpfs, () => {
  const storageManager = fakeOpfs();
  return { storageManager, startWorker: fakeWorker(storageManager, { handles: false }).startWorker };
});

test("storage-opfs: a full disk answers full, and leaves the entry as it was", async () => {
  const storageManager = fakeOpfs();
  const { startWorker, started } = fakeWorker(storageManager, { room: 5 });
  const t = createTestProgram([{ id: "s", components: [{ key: "storage", type: StorageOpfs, props: { storageManager, startWorker } }] }]);
  const S = { thing: "s", component: "storage" };
  for (const bytes of [new Uint8Array([1, 2, 3, 4]), new Uint8Array([5, 6, 7])]) await t.request(S, "writeBytes", { key: "pak", bytes, append: true, reply: t.replyTo("wrote") });
  await t.request(S, "stat", { keys: ["pak"], reply: t.replyTo("stat") });
  assert.deepEqual(t.payloads("wrote"), [{ key: "pak", size: 4 }, { error: "The storage took no more bytes.", full: true }]);
  assert.deepEqual(t.payloads("stat"), [{ entries: [{ key: "pak", size: 4 }] }]);
  assert.equal(started.length, 1, "one Worker does all the writing");
});

test("storage-opfs: a Worker that breaks is given up, and the write goes on without it", async () => {
  const storageManager = fakeOpfs();
  let ended = 0;
  const startWorker = (): AppendWorker => {
    const worker: AppendWorker = { onmessage: null, onerror: null, terminate: () => void ended++, postMessage: () => setTimeout(() => worker.onerror?.({}), 1) };
    return worker;
  };
  const t = createTestProgram([{ id: "s", components: [{ key: "storage", type: StorageOpfs, props: { storageManager, startWorker } }] }]);
  await t.request({ thing: "s", component: "storage" }, "writeBytes", { key: "pak", bytes: new Uint8Array([1]), reply: t.replyTo("wrote") });
  assert.deepEqual([t.payloads("wrote"), ended], [[{ key: "pak", size: 1 }], 1]);
});
