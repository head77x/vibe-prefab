// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runStorageConformance } from "../../interfaces/storage.testkit.js";
import { StorageMemory } from "./index.js";

runStorageConformance("storage-memory", StorageMemory, () => ({}));

test("storage-memory: starts with the initial entries", async () => {
  const t = createTestProgram([{ id: "s", components: [{ key: "storage", type: StorageMemory, props: { initial: { a: "A" } } }] }]);
  await t.request({ thing: "s", component: "storage" }, "read", { keys: ["a"], reply: t.replyTo("got") });
  assert.deepEqual(t.payloads("got"), [{ entries: [{ key: "a", text: "A" }] }]);
});
