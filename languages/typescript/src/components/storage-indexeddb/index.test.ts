// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { createTestProgram } from "../../framework/testing.js";
import { runStorageConformance } from "../../interfaces/storage.testkit.js";
import { StorageIndexedDb } from "./index.js";

runStorageConformance("storage-indexeddb", StorageIndexedDb, () => ({ databaseName: "test", indexedDB: new IDBFactory() }));

test("storage-indexeddb: entries persist across components on the same database", async () => {
  const indexedDB = new IDBFactory();
  const t = createTestProgram([
    { id: "a", components: [{ key: "storage", type: StorageIndexedDb, props: { databaseName: "db", indexedDB } }] },
    { id: "b", components: [{ key: "storage", type: StorageIndexedDb, props: { databaseName: "db", indexedDB } }] },
  ]);
  await t.request({ thing: "a", component: "storage" }, "write", { key: "k", text: "v" });
  await t.request({ thing: "b", component: "storage" }, "read", { keys: ["k"], reply: t.replyTo("got") });
  assert.deepEqual(t.payloads("got"), [{ entries: [{ key: "k", text: "v" }] }]);
});
