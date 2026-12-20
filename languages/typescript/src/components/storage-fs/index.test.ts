// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runStorageConformance } from "../../interfaces/storage.testkit.js";
import { StorageFs } from "./index.js";

const fresh = () => mkdtemp(join(tmpdir(), "storage-fs-"));

runStorageConformance("storage-fs", StorageFs, async () => ({ root: join(await fresh(), "store") }));

test("storage-fs: one file per key with the extension; other files are ignored", async () => {
  const root = await fresh();
  await writeFile(join(root, "other.txt"), "x");
  await writeFile(join(root, ".hidden.md"), "x");
  const t = createTestProgram([{ id: "s", components: [{ key: "storage", type: StorageFs, props: { root, extension: ".md" } }] }]);
  const S = { thing: "s", component: "storage" };
  await t.request(S, "write", { key: "note-1", text: "hello" });
  assert.equal(await readFile(join(root, "note-1.md"), "utf8"), "hello");
  assert.deepEqual((await readdir(root)).sort(), [".hidden.md", "note-1.md", "other.txt"]);
  await t.request(S, "list", { reply: t.replyTo("keys") });
  assert.deepEqual(t.payloads("keys"), [{ keys: ["note-1"] }]);
});
