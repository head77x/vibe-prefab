// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { Dataset } from "../dataset/index.js";
import { HttpMemory } from "../http-memory/index.js";
import { base64, pick, RestClient } from "./index.js";

const setup = (rest: Record<string, unknown> = {}) =>
  createTestProgram([
    {
      id: "api",
      components: [
        {
          key: "http",
          type: HttpMemory,
          props: {
            routes: [
              { path: "/v1/customers", method: "GET", body: { data: { items: [{ id: 1, name: "Ada" }, { id: 2, name: "Linus" }] } } },
              { path: "/v1/customers/:id", method: "PUT", echo: true },
              { path: "/v1/private", status: 401, body: { message: "no" } },
            ],
          },
        },
        { key: "rest", type: RestClient, props: { baseURL: "https://api.example.test/v1", onAfterExecute: PROBE, onError: PROBE, ...rest } },
      ],
    },
    { id: "customers", components: [{ key: "dataset", type: Dataset, props: { fields: [{ name: "id", type: "number" }, { name: "name", type: "string" }] } }] },
  ]);
const REST = { thing: "api", component: "rest" };

test("rest-client: helpers", () => {
  assert.equal(base64("user:pässword"), "dXNlcjpww6Rzc3dvcmQ=");
  assert.deepEqual(pick({ a: { b: [1] } }, "a.b"), [1]);
  assert.deepEqual(pick({ a: 1 }, ""), { a: 1 });
});

test("rest-client: resources, params, query, JSON body, and authentication", async () => {
  const t = setup({ auth: { kind: "bearer", token: "T0K" }, headers: { "x-app": "gallery" } });
  await t.request(REST, "execute", { method: "PUT", resource: "customers/{id}", params: { id: 7 }, query: { dry: true }, body: { name: "Grace" }, reply: t.replyTo("put") });
  const echo = t.payloads("put")[0]?.data as { method: string; path: string; query: Record<string, string>; params: Record<string, string>; headers: Record<string, string>; body: string };
  assert.deepEqual([echo.method, echo.path, echo.query, echo.params], ["PUT", "/v1/customers/7", { dry: "true" }, { id: "7" }]);
  assert.deepEqual([echo.headers.authorization, echo.headers["x-app"], echo.headers["content-type"], echo.headers.accept], ["Bearer T0K", "gallery", "application/json", "application/json"]);
  assert.equal(echo.body, '{"name":"Grace"}');
  await t.request(REST, "setAuth", { auth: { kind: "apiKey", name: "key", value: "abc", in: "query" } });
  await t.request(REST, "execute", { method: "PUT", resource: "customers/{id}", params: { id: 1 }, reply: t.replyTo("key") });
  assert.deepEqual((t.payloads("key")[0]?.data as { query: Record<string, string> }).query, { key: "abc" });
});

test("rest-client: errors and the dataset adapter", async () => {
  const t = setup({ dataset: { thing: "customers", component: "dataset" }, rootElement: "data.items" });
  await t.request(REST, "execute", { resource: "customers" });
  await t.request({ thing: "customers", component: "dataset" }, "getRecords", { reply: t.replyTo("rows") });
  assert.deepEqual(t.payloads("rows")[0]?.records, [{ id: 1, name: "Ada" }, { id: 2, name: "Linus" }]);
  await t.request(REST, "execute", { resource: "private", reply: t.replyTo("denied") });
  assert.deepEqual([t.payloads("denied")[0]?.status, t.payloads("denied")[0]?.ok], [401, false]);
  assert.deepEqual(t.payloads("onError")[0], { sender: "api", method: "GET", url: "https://api.example.test/v1/private", status: 401, error: "HTTP 401" });
  await t.request(REST, "setBaseURL", { baseURL: "nope" });
  await t.request(REST, "execute", { resource: "x", reply: t.replyTo("bad") });
  assert.match(String(t.payloads("bad")[0]?.error), /invalid URL/);
  assert.equal(t.payloads("onAfterExecute").length, 2);
});
