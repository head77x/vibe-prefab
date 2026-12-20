// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { StorageMemory } from "../storage-memory/index.js";
import { coerce, compileFilter, type DataChange, Dataset } from "./index.js";

const FIELDS = [
  { name: "id", type: "number" as const },
  { name: "name", type: "string" as const, required: true, size: 20 },
  { name: "country", type: "string" as const, default: "Korea" },
  { name: "amount", type: "number" as const, min: 0 },
  { name: "vip", type: "boolean" as const },
];
const RECORDS = [
  { id: 1, name: "Ada", country: "UK", amount: 120, vip: true },
  { id: 2, name: "Linus", country: "Finland", amount: 40, vip: false },
  { id: 3, name: "Grace", country: "USA", amount: 300, vip: true },
];
const DS = { thing: "data", component: "ds" };

function setup(props: Record<string, unknown> = {}, extra: { id: string; components: { key: string; type: never; props?: Record<string, unknown> }[] }[] = []) {
  const t = createTestProgram([{ id: "data", components: [{ key: "ds", type: Dataset, props: { fields: FIELDS, records: RECORDS, onAfterPost: PROBE, onError: PROBE, onAfterDelete: PROBE, ...props } }] }, ...extra]);
  let n = 0;
  const current = async () => {
    const name = `cur${n++}`;
    await t.request(DS, "getCurrent", { reply: t.replyTo(name) });
    return t.payloads(name)[0] as { current: Record<string, unknown> | null; recNo: number; recordCount: number; state: string };
  };
  const names = async () => {
    const name = `rec${n++}`;
    await t.request(DS, "getRecords", { reply: t.replyTo(name) });
    return (t.payloads(name)[0]?.records as { name: string }[]).map((r) => r.name);
  };
  return { t, current, names, call: (action: string, payload: Record<string, unknown> = {}) => t.request(DS, action, payload) };
}

test("dataset: filter expressions read like Delphi's", () => {
  const r = { Name: "Ada Lovelace", Country: "UK", Amount: 120, Vip: true, Note: null };
  const yes = (f: string) => assert.equal(compileFilter(f)(r), true, f);
  const no = (f: string) => assert.equal(compileFilter(f)(r), false, f);
  yes("");
  yes("Country = 'UK'");
  yes("country = 'uk'");
  yes("Amount >= 100 and Vip");
  yes("Amount < 50 or Country <> 'USA'");
  yes("Name like 'ada%'");
  yes("Name like '%Love_ace'");
  yes("not (Amount > 200)");
  yes("Note is null");
  yes("[Country] = \"UK\"");
  no("Note is not null");
  no("Vip = false");
  no("Amount > 120");
  assert.throws(() => compileFilter("Amount >"), /ends too early/);
  assert.throws(() => compileFilter("Amount = 1 1"), /unexpected/);
  assert.equal(coerce("number", "1,200"), 1200);
  assert.equal(coerce("boolean", "true"), true);
  assert.equal(coerce("string", ""), null);
  assert.equal(coerce("date", "2026-11-29T10:00"), "2026-11-29");
});

test("dataset: navigation, filter, and index order", async () => {
  const d = setup();
  assert.equal((await d.current()).current?.name, "Ada");
  await d.call("last");
  await d.call("prior");
  assert.deepEqual([(await d.current()).recNo, (await d.current()).current?.name], [1, "Linus"]);
  await d.call("locate", { field: "name", value: "gr", partial: true, caseInsensitive: true, reply: d.t.replyTo("found") });
  assert.deepEqual(d.t.payloads("found")[0], { found: true, recNo: 2 });
  await d.call("setIndex", { indexFieldNames: "amount:D" });
  assert.deepEqual(await d.names(), ["Grace", "Ada", "Linus"]);
  assert.equal((await d.current()).current?.name, "Grace");
  await d.call("setFilter", { filter: "vip" });
  assert.deepEqual(await d.names(), ["Grace", "Ada"]);
  await d.call("setFilter", { filter: "amount >" });
  assert.match(String(d.t.payloads("onError")[0]?.error), /filter/);
  assert.deepEqual(await d.names(), ["Grace", "Ada"]);
  await d.call("aggregate", { field: "amount", op: "sum", reply: d.t.replyTo("sum") });
  await d.call("aggregate", { field: "amount", op: "avg", reply: d.t.replyTo("avg") });
  assert.equal(d.t.payloads("sum")[0]?.value, 420);
  assert.equal(d.t.payloads("avg")[0]?.value, 210);
});

test("dataset: append, edit, post, cancel, delete, with validation and auto-post on move", async () => {
  const d = setup();
  await d.call("append");
  let c = await d.current();
  assert.deepEqual([c.state, c.current?.id, c.current?.country, c.current?.vip], ["insert", 4, "Korea", false]);
  await d.call("post");
  assert.match(String(d.t.payloads("onError")[0]?.error), /name is required/);
  await d.call("setField", { field: "name", value: "Margaret" });
  await d.call("setField", { field: "amount", value: "75" });
  await d.call("first"); // moving posts the pending record
  assert.deepEqual(await d.names(), ["Ada", "Linus", "Grace", "Margaret"]);
  assert.equal(d.t.payloads("onAfterPost")[0]?.inserted, true);
  assert.equal((d.t.payloads("onAfterPost")[0]?.record as { amount: number }).amount, 75);

  await d.call("setField", { field: "name", value: "Ada L." });
  assert.equal((await d.current()).state, "edit");
  await d.call("cancel");
  assert.equal((await d.current()).current?.name, "Ada");
  await d.call("setField", { field: "amount", value: -5 });
  await d.call("next");
  assert.match(String(d.t.payloads("onError").at(-1)?.error), /amount must be at least 0/);
  assert.equal((await d.current()).recNo, 0);
  await d.call("cancel");
  await d.call("insert");
  await d.call("setField", { field: "name", value: "First" });
  await d.call("post");
  assert.deepEqual(await d.names(), ["First", "Ada", "Linus", "Grace", "Margaret"]);
  await d.call("delete");
  assert.deepEqual(await d.names(), ["Ada", "Linus", "Grace", "Margaret"]);
  assert.equal((d.t.payloads("onAfterDelete")[0]?.record as { name: string }).name, "First");
});

test("dataset: subscribers hear data, scroll, state, and field changes", async () => {
  const d = setup();
  await d.call("subscribe", { to: PROBE, action: "change" });
  await d.call("next");
  await d.call("setField", { field: "name", value: "L" });
  const changes = d.t.payloads("change") as unknown as DataChange[];
  assert.deepEqual(changes.map((c) => c.reason), ["data", "scroll", "state", "field"]);
  assert.equal(changes[0]?.records?.length, 3);
  assert.equal(changes[1]?.records, undefined);
  assert.deepEqual([changes[3]?.field, changes[3]?.current?.name, changes[3]?.state], ["name", "L", "edit"]);
});

test("dataset: master-detail shows the master record's details and fills the link on insert", async () => {
  const ORDERS = { thing: "orders", component: "ds" };
  const d = setup({}, [
    {
      id: "orders",
      components: [
        {
          key: "ds",
          type: Dataset as never,
          props: {
            fields: [{ name: "id", type: "number" }, { name: "customerId", type: "number" }, { name: "item", type: "string" }],
            records: [{ id: 1, customerId: 1, item: "Engine" }, { id: 2, customerId: 3, item: "Compiler" }, { id: 3, customerId: 1, item: "Notes" }],
            master: DS,
            masterFields: "id",
            detailFields: "customerId",
          },
        },
      ],
    },
  ]);
  const items = async () => {
    await d.t.request(ORDERS, "getRecords", { reply: d.t.replyTo("o") });
    return (d.t.payloads("o").at(-1)?.records as { item: string }[]).map((r) => r.item);
  };
  await d.t.program.whenIdle();
  assert.deepEqual(await items(), ["Engine", "Notes"]);
  await d.call("last");
  assert.deepEqual(await items(), ["Compiler"]);
  await d.t.request(ORDERS, "append");
  await d.t.request(ORDERS, "setField", { field: "item", value: "Debugger" });
  await d.t.request(ORDERS, "post");
  assert.deepEqual(await items(), ["Compiler", "Debugger"]);
  await d.t.request(ORDERS, "getCurrent", { reply: d.t.replyTo("oc") });
  assert.deepEqual(d.t.payloads("oc")[0]?.current, { id: 4, customerId: 3, item: "Debugger" });
});

test("dataset: loads from and saves to a storage component", async () => {
  const STORE = { thing: "store", component: "storage" };
  const d = setup({ records: [], storage: STORE, storageKey: "customers" }, [{ id: "store", components: [{ key: "storage", type: StorageMemory as never, props: { initial: { customers: JSON.stringify(RECORDS.slice(0, 2)) } } }] }]);
  await d.t.program.whenIdle();
  assert.deepEqual(await d.names(), ["Ada", "Linus"]);
  await d.call("delete");
  await d.t.request(STORE, "read", { keys: ["customers"], reply: d.t.replyTo("saved") });
  const saved = JSON.parse((d.t.payloads("saved")[0]?.entries as { text: string }[])[0]?.text ?? "[]") as { name: string }[];
  assert.deepEqual(saved.map((r) => r.name), ["Linus"]);
});

test("dataset: where counts, lists, and deletes over every record, whatever the filter shows", async () => {
  const d = setup({ filter: "vip" });
  assert.deepEqual(await d.names(), ["Ada", "Grace"]);
  await d.call("aggregate", { field: "id", op: "count", where: "not vip", reply: d.t.replyTo("notVip") });
  await d.call("aggregate", { field: "id", op: "count", where: "", reply: d.t.replyTo("all") });
  await d.call("aggregate", { field: "id", op: "count", reply: d.t.replyTo("view") });
  assert.deepEqual([d.t.payloads("notVip")[0]?.value, d.t.payloads("all")[0]?.value, d.t.payloads("view")[0]?.value], [1, 3, 2]);
  await d.call("getRecords", { where: "amount < 100", reply: d.t.replyTo("cheap") });
  assert.deepEqual((d.t.payloads("cheap")[0]?.records as { name: string }[]).map((r) => r.name), ["Linus"]);
  await d.call("getRecords", { where: "amount <", reply: d.t.replyTo("bad") });
  assert.match(String(d.t.payloads("bad")[0]?.error), /cannot read the filter/);

  // deleteWhere removes matching records the view does not show, keeps the cursor's record, and saves once.
  const storage = { thing: "store", component: "storage" };
  const s = setup({ filter: "vip", storage, storageKey: "people" }, [{ id: "store", components: [{ key: "storage", type: StorageMemory as never }] }]);
  await s.t.program.whenIdle();
  await s.call("last");
  await s.call("deleteWhere", { where: "amount < 200", reply: s.t.replyTo("deleted") });
  assert.equal(s.t.payloads("deleted")[0]?.deleted, 2);
  assert.deepEqual(await s.names(), ["Grace"]);
  assert.equal((await s.current()).current?.name, "Grace");
  assert.deepEqual(s.t.payloads("onAfterDelete").map((p) => (p.record as { name: string }).name), ["Ada", "Linus"]);
  await s.t.request(storage, "read", { keys: ["people"], reply: s.t.replyTo("saved") });
  const saved = JSON.parse((s.t.payloads("saved")[0]?.entries as { text: string }[])[0]?.text ?? "[]") as { name: string }[];
  assert.deepEqual(saved.map((r) => r.name), ["Grace"]);
});
