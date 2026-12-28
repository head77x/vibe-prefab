// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram } from "../framework/testing.js";

const DB = { thing: "db", component: "database" };

const sks = (answer: { items?: { sk?: string }[] } | undefined) => (answer?.items ?? []).map((item) => item.sk);

const TABLES = [
  { name: "notes", partitionKey: "pk", sortKey: "sk" },
  { name: "users", partitionKey: "id" },
];

/**
 * Shared conformance tests for the database interface. Every database component runs this same suite.
 * `props` must give a fresh, empty database each time it is called. The suite declares tables `notes`
 * (partition `pk`, sort `sk`) and `users` (partition `id`); implementations merge those with any tables
 * the props already name.
 */
export function runDatabaseConformance(name: string, type: ComponentClass, props: () => Record<string, unknown> | Promise<Record<string, unknown>>): void {
  const setup = async () => {
    const given = await props();
    const tables = [...TABLES, ...((given.tables as typeof TABLES | undefined) ?? []).filter((table) => !TABLES.some((known) => known.name === table.name))];
    const t = createTestProgram([{ id: "db", components: [{ key: "database", type, props: { ...given, tables } }] }]);
    const ask = async (action: string, payload: Record<string, unknown>) => {
      const before = t.received.length;
      await t.request(DB, action, { ...payload, reply: t.replyTo("answer") });
      return t.received.slice(before).find((r) => r.action === "answer")?.payload as { items?: { sk?: string; id?: string }[]; lastKey?: unknown; error?: string } | undefined;
    };
    return { t, ask };
  };

  test(`${name}: put then get returns the item, and put overwrites`, async () => {
    const { ask } = await setup();
    const first = { pk: "a", sk: "1", text: "one" };
    assert.deepEqual(await ask("put", { table: "notes", item: first }), { item: first });
    await ask("put", { table: "notes", item: { pk: "a", sk: "1", text: "two" } });
    assert.deepEqual(await ask("get", { table: "notes", key: { pk: "a", sk: "1" } }), { item: { pk: "a", sk: "1", text: "two" } });
  });

  test(`${name}: get of a missing item answers null, and delete reports whether it existed`, async () => {
    const { ask } = await setup();
    assert.deepEqual(await ask("get", { table: "users", key: { id: "missing" } }), { item: null });
    await ask("put", { table: "users", item: { id: "u1", name: "Ada" } });
    assert.deepEqual(await ask("delete", { table: "users", key: { id: "u1" } }), { removed: true });
    assert.deepEqual(await ask("delete", { table: "users", key: { id: "u1" } }), { removed: false });
    assert.deepEqual(await ask("get", { table: "users", key: { id: "u1" } }), { item: null });
  });

  test(`${name}: query reads one partition in sort-key order and honours sort conditions`, async () => {
    const { ask } = await setup();
    for (const sk of ["c", "a", "b", "a1"]) await ask("put", { table: "notes", item: { pk: "p", sk, n: sk } });
    await ask("put", { table: "notes", item: { pk: "other", sk: "a", n: "other" } });
    assert.deepEqual((await ask("query", { table: "notes", partition: "p" }))?.items, [
      { pk: "p", sk: "a", n: "a" },
      { pk: "p", sk: "a1", n: "a1" },
      { pk: "p", sk: "b", n: "b" },
      { pk: "p", sk: "c", n: "c" },
    ]);
    assert.deepEqual((await ask("query", { table: "notes", partition: "p", sort: "b" }))?.items, [{ pk: "p", sk: "b", n: "b" }]);
    assert.deepEqual(sks(await ask("query", { table: "notes", partition: "p", sort: "b", sortOp: "ge" })), ["b", "c"]);
    assert.deepEqual(sks(await ask("query", { table: "notes", partition: "p", sort: "a", sortOp: "begins_with" })), ["a", "a1"]);
    assert.deepEqual(sks(await ask("query", { table: "notes", partition: "p", sort: "a", sortTo: "b", sortOp: "between" })), ["a", "a1", "b"]);
    assert.deepEqual(sks(await ask("query", { table: "notes", partition: "p", forward: false })), ["c", "b", "a1", "a"]);
  });

  test(`${name}: query and scan page with lastKey`, async () => {
    const { ask } = await setup();
    for (const sk of ["1", "2", "3"]) await ask("put", { table: "notes", item: { pk: "p", sk } });
    const first = await ask("query", { table: "notes", partition: "p", limit: 2 });
    assert.deepEqual(sks(first), ["1", "2"]);
    assert.deepEqual(first?.lastKey, { pk: "p", sk: "2" });
    const second = await ask("query", { table: "notes", partition: "p", limit: 2, startKey: first?.lastKey as Record<string, string> });
    assert.deepEqual(sks(second), ["3"]);
    assert.equal(second?.lastKey, undefined);
    const scan = await ask("scan", { table: "notes", limit: 2 });
    assert.equal(scan?.items?.length, 2);
    assert.ok(scan?.lastKey);
    const rest = await ask("scan", { table: "notes", startKey: scan?.lastKey as Record<string, string> });
    const seen = [...sks(scan), ...sks(rest)].sort();
    assert.deepEqual(seen, ["1", "2", "3"]);
  });

  test(`${name}: batchWrite puts and deletes`, async () => {
    const { ask } = await setup();
    assert.deepEqual(await ask("batchWrite", { table: "users", puts: [{ id: "a", n: 1 }, { id: "b", n: 2 }] }), { written: 2, deleted: 0 });
    assert.deepEqual(await ask("batchWrite", { table: "users", deletes: [{ id: "a" }], puts: [{ id: "c", n: 3 }] }), { written: 1, deleted: 1 });
    const scanned = [...((await ask("scan", { table: "users" }))?.items ?? [])].sort((a, b) => ((a.id ?? "") < (b.id ?? "") ? -1 : 1));
    assert.deepEqual(scanned, [
      { id: "b", n: 2 },
      { id: "c", n: 3 },
    ]);
  });

  test(`${name}: keeps nested documents and unicode`, async () => {
    const { ask } = await setup();
    const item = { id: "u", name: "한글", tags: ["a", "b"], meta: { ok: true, n: null } };
    await ask("put", { table: "users", item });
    assert.deepEqual(await ask("get", { table: "users", key: { id: "u" } }), { item });
  });

  test(`${name}: bad requests answer with an error`, async () => {
    const { t, ask } = await setup();
    assert.match(String((await ask("put", { table: "missing", item: { id: "a" } }))?.error), /Unknown table/);
    assert.match(String((await ask("put", { table: "users", item: { name: "x" } }))?.error), /key\.id/);
    assert.match(String((await ask("get", { table: "notes", key: { pk: "a" } }))?.error), /key\.sk/);
    assert.match(String((await ask("query", { table: "users", partition: "a", sort: "b" }))?.error), /no sort key/);
    assert.match(String((await ask("scan", { table: "users", limit: 0 }))?.error), /limit/);
    assert.deepEqual(t.errors, []);
  });
}
