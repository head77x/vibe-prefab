// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { TextSearch } from "./index.js";

const S = { thing: "s", component: "search" };
const item = (key: string, created: string, extra: Record<string, unknown> = {}) => ({ key, created, title: key, tags: [], body: "", ...extra });

async function search(payload: Record<string, unknown>, props: Record<string, unknown> = {}) {
  const t = createTestProgram([{ id: "s", components: [{ key: "search", type: TextSearch, props }] }]);
  await t.request(S, "search", { ...payload, reply: t.replyTo("found") });
  return (t.payloads("found")[0]?.items as { key: string }[]).map((i) => i.key);
}

test("everything newest first when there is no query or tag; ties broken by key", async () => {
  assert.deepEqual(await search({ items: [item("a", "1"), item("c", "2"), item("b", "2")] }), ["c", "b", "a"]);
});

test("every word must appear somewhere in the text fields, ignoring case", async () => {
  const items = [item("a", "1", { title: "Alpha", body: "one" }), item("b", "2", { title: "Beta", tags: ["one"] })];
  assert.deepEqual(await search({ items, query: "ONE" }), ["b", "a"]);
  assert.deepEqual(await search({ items, query: "alpha one" }), ["a"]);
  assert.deepEqual(await search({ items, query: "alpha beta" }), []);
});

test("the tag must match exactly, ignoring case and spaces", async () => {
  assert.deepEqual(await search({ items: [item("a", "1", { tags: ["Work"] }), item("b", "2", { tags: ["workout"] })], tag: " work " }), ["a"]);
});

test("sorting is configurable", async () => {
  const items = [item("b", "1"), item("a", "2")];
  assert.deepEqual(await search({ items }, { sortField: "key", descending: false }), ["a", "b"]);
  assert.deepEqual(await search({ items }, { sortField: "" }), ["b", "a"]);
});
