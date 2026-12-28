// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runDatabaseConformance } from "../../interfaces/database.testkit.js";
import { DatabaseDynamodb } from "./index.js";
import { unmarshalItem } from "./dynamo.js";

type Attr = Record<string, unknown>;
type Item = Record<string, Attr>;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function keyOf(item: Item, partition: string, sort?: string): string {
  const pk = JSON.stringify(item[partition]);
  return sort ? `${pk}\0${JSON.stringify(item[sort])}` : pk;
}

function attrText(attr: Attr | undefined): string {
  if (!attr) return "";
  if ("S" in attr) return String(attr.S);
  if ("N" in attr) return String(attr.N);
  return JSON.stringify(attr);
}

function compareAttr(a: Attr | undefined, b: Attr | undefined): number {
  if (a && b && "N" in a && "N" in b) return Number(a.N) - Number(b.N);
  const left = attrText(a);
  const right = attrText(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

/** A tiny DynamoDB JSON server: enough Put, Get, Delete, Query, Scan, and BatchWrite for the conformance suite. */
export async function startDynamoMock(): Promise<{ endpoint: string; close: () => Promise<void> }> {
  const tables = new Map<string, Map<string, Item>>();
  const schemas = new Map<string, { partition: string; sort?: string }>([
    ["notes", { partition: "pk", sort: "sk" }],
    ["users", { partition: "id" }],
  ]);
  const store = (name: string) => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };
  const schemaOf = (name: string) => schemas.get(name) ?? { partition: "pk", sort: "sk" };

  const server: Server = createServer((req, res) => {
    void (async () => {
      const target = String(req.headers["x-amz-target"] ?? "").replace("DynamoDB_20120810.", "");
      const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/x-amz-json-1.0" });
        res.end(JSON.stringify(payload));
      };
      try {
        if (target === "PutItem") {
          const item = body.Item as Item;
          const schema = schemaOf(String(body.TableName));
          store(String(body.TableName)).set(keyOf(item, schema.partition, schema.sort), item);
          return send(200, {});
        }
        if (target === "GetItem") {
          const key = body.Key as Item;
          const schema = schemaOf(String(body.TableName));
          const item = store(String(body.TableName)).get(keyOf(key, schema.partition, schema.sort));
          return send(200, item ? { Item: item } : {});
        }
        if (target === "DeleteItem") {
          const key = body.Key as Item;
          const schema = schemaOf(String(body.TableName));
          const table = store(String(body.TableName));
          const id = keyOf(key, schema.partition, schema.sort);
          const old = table.get(id);
          table.delete(id);
          return send(200, old ? { Attributes: old } : {});
        }
        if (target === "Query" || target === "Scan") {
          const schema = schemaOf(String(body.TableName));
          let items = [...store(String(body.TableName)).values()];
          if (target === "Query") {
            const values = body.ExpressionAttributeValues as Record<string, Attr>;
            const names = body.ExpressionAttributeNames as Record<string, string>;
            const pkName = names["#pk"] ?? schema.partition;
            items = items.filter((item) => compareAttr(item[pkName], values[":pk"]) === 0);
            const expression = String(body.KeyConditionExpression ?? "");
            if (schema.sort && expression.includes("#sk")) {
              items = items.filter((item) => matchSort(item[schema.sort as string], expression, values));
            }
            items.sort((a, b) => compareAttr(a[schema.sort ?? schema.partition], b[schema.sort ?? schema.partition]));
            if (body.ScanIndexForward === false) items.reverse();
          }
          const start = body.ExclusiveStartKey as Item | undefined;
          if (start) {
            const id = keyOf(start, schema.partition, schema.sort);
            const index = items.findIndex((item) => keyOf(item, schema.partition, schema.sort) === id);
            items = index < 0 ? [] : items.slice(index + 1);
          }
          const limit = typeof body.Limit === "number" ? body.Limit : items.length;
          const page = items.slice(0, limit);
          const last = items.length > page.length ? page[page.length - 1] : undefined;
          const lastKey = last ? Object.fromEntries([schema.partition, schema.sort].filter(Boolean).map((name) => [name as string, last[name as string]])) : undefined;
          return send(200, { Items: page, Count: page.length, ...(lastKey ? { LastEvaluatedKey: lastKey } : {}) });
        }
        if (target === "BatchWriteItem") {
          const requests = body.RequestItems as Record<string, { PutRequest?: { Item: Item }; DeleteRequest?: { Key: Item } }[]>;
          for (const [name, writes] of Object.entries(requests)) {
            const schema = schemaOf(name);
            const table = store(name);
            for (const write of writes) {
              if (write.PutRequest) table.set(keyOf(write.PutRequest.Item, schema.partition, schema.sort), write.PutRequest.Item);
              if (write.DeleteRequest) table.delete(keyOf(write.DeleteRequest.Key, schema.partition, schema.sort));
            }
          }
          return send(200, { UnprocessedItems: {} });
        }
        send(400, { message: `Unsupported ${target}` });
      } catch (failure) {
        send(500, { message: failure instanceof Error ? failure.message : String(failure) });
      }
    })();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  server.unref();
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    endpoint: `http://127.0.0.1:${port}/`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

function matchSort(value: Attr | undefined, expression: string, values: Record<string, Attr>): boolean {
  if (expression.includes("begins_with")) return attrText(value).startsWith(attrText(values[":sk"]));
  if (expression.includes("BETWEEN")) return compareAttr(value, values[":sk"]) >= 0 && compareAttr(value, values[":sk2"]) <= 0;
  const order = compareAttr(value, values[":sk"]);
  if (expression.includes("#sk =")) return order === 0;
  if (expression.includes("#sk <=")) return order <= 0;
  if (expression.includes("#sk <")) return order < 0;
  if (expression.includes("#sk >=")) return order >= 0;
  if (expression.includes("#sk >")) return order > 0;
  return true;
}

runDatabaseConformance("database-dynamodb", DatabaseDynamodb, async () => {
  const mock = await startDynamoMock();
  return { endpoint: mock.endpoint, region: "us-east-1", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret" };
});

test("database-dynamodb: missing credentials answer with an error", async () => {
  const t = createTestProgram([{ id: "db", components: [{ key: "database", type: DatabaseDynamodb, props: { tables: [{ name: "users", partitionKey: "id" }], endpoint: "http://127.0.0.1:9/" } }] }]);
  const previous = { id: process.env.AWS_ACCESS_KEY_ID, secret: process.env.AWS_SECRET_ACCESS_KEY };
  delete process.env.AWS_ACCESS_KEY_ID;
  delete process.env.AWS_SECRET_ACCESS_KEY;
  try {
    await t.request({ thing: "db", component: "database" }, "get", { table: "users", key: { id: "a" }, reply: t.replyTo("got") });
    assert.match(String(t.payloads("got")[0]?.error), /credentials/);
  } finally {
    if (previous.id) process.env.AWS_ACCESS_KEY_ID = previous.id;
    if (previous.secret) process.env.AWS_SECRET_ACCESS_KEY = previous.secret;
  }
});

test("database-dynamodb: marshal round-trips a nested item", () => {
  const item = { id: "u", n: 2, ok: true, tags: ["a"], meta: { note: null } };
  assert.deepEqual(unmarshalItem({ id: { S: "u" }, n: { N: "2" }, ok: { BOOL: true }, tags: { L: [{ S: "a" }] }, meta: { M: { note: { NULL: true } } } }), item);
});
