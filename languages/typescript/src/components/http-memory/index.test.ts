// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { createTestProgram } from "../../framework/testing.js";
import { CONFORMANCE_ROUTES, runHttpConformance } from "../../interfaces/http.testkit.js";
import { HttpMemory } from "./index.js";

runHttpConformance("http-memory", HttpMemory, async () => ({ props: { routes: CONFORMANCE_ROUTES }, base: "https://api.example.test", close: async () => {} }));

class Backend extends Component {
  onRequest({ id, method, params }: { id: string; method: string; params: Record<string, string> }): void {
    this.send({ thing: "net", component: "http" }, "respond", { id, status: method === "DELETE" ? 204 : 200, body: { deleted: params.id ?? null } });
  }
}

test("http-memory: requests no route answers go to onRequest, and respond answers them", async () => {
  const t = createTestProgram([
    { id: "backend", components: [{ key: "backend", type: Backend }] },
    { id: "net", components: [{ key: "http", type: HttpMemory, props: { onRequest: { thing: "backend", component: "backend" } } }] },
  ]);
  const NET = { thing: "net", component: "http" };
  await t.request(NET, "request", { method: "DELETE", url: "https://x.test/things/9", reply: t.replyTo("r") });
  assert.deepEqual([t.payloads("r")[0]?.status, t.payloads("r")[0]?.body], [204, '{"deleted":null}']);
  await t.request(NET, "setRoute", { route: { path: "/things/:id", method: "DELETE", status: 202, body: "gone" } });
  await t.request(NET, "request", { method: "DELETE", url: "https://x.test/things/9", reply: t.replyTo("r2") });
  assert.deepEqual([t.payloads("r2")[0]?.status, t.payloads("r2")[0]?.body], [202, "gone"]);
  await t.request(NET, "getRequests", { reply: t.replyTo("log") });
  assert.deepEqual((t.payloads("log")[0]?.requests as { method: string }[]).map((r) => r.method), ["DELETE", "DELETE"]);
});
