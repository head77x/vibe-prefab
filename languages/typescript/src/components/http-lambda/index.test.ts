// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { createTestProgram } from "../../framework/testing.js";
import { HttpLambda } from "./index.js";

class Api extends Component {
  onRequest({ id, method, path, body, query }: { id: string; method: string; path: string; body: string; query: Record<string, string> }): void {
    this.send({ thing: "lambda", component: "lambda" }, "respond", { id, status: 201, body: { method, path, got: body, query } });
  }
}

test("http-lambda: routes, onRequest with respond, CORS, and base64 bodies", async () => {
  const t = createTestProgram([
    { id: "api", components: [{ key: "api", type: Api }] },
    { id: "lambda", components: [{ key: "lambda", type: HttpLambda, props: { routes: [{ path: "/hello", body: "hi" }, { path: "/bytes", body: new Uint8Array([65, 66]) }], onRequest: { thing: "api", component: "api" } } }] },
  ]);
  const lambda = { thing: "lambda", component: "lambda" };
  await t.request(lambda, "handle", { event: { version: "2.0", rawPath: "/hello", requestContext: { http: { method: "GET", path: "/hello" } } }, reply: t.replyTo("hello") });
  assert.equal(t.payloads("hello")[0]?.statusCode, 200);
  assert.equal(t.payloads("hello")[0]?.body, "hi");
  assert.equal((t.payloads("hello")[0]?.headers as Record<string, string>)["access-control-allow-origin"], "*");

  await t.request(lambda, "handle", {
    event: { version: "2.0", rawPath: "/orders", rawQueryString: "a=1", body: "x=1", requestContext: { http: { method: "POST", path: "/orders" } } },
    reply: t.replyTo("posted"),
  });
  assert.equal(t.payloads("posted")[0]?.statusCode, 201);
  assert.deepEqual(JSON.parse(String(t.payloads("posted")[0]?.body)), { method: "POST", path: "/orders", got: "x=1", query: { a: "1" } });

  await t.request(lambda, "handle", { event: { rawPath: "/orders", requestContext: { http: { method: "OPTIONS" } } }, reply: t.replyTo("preflight") });
  assert.equal(t.payloads("preflight")[0]?.statusCode, 204);

  await t.request(lambda, "handle", {
    event: { rawPath: "/echo", body: Buffer.from("한글").toString("base64"), isBase64Encoded: true, requestContext: { http: { method: "POST" } } },
    reply: t.replyTo("decoded"),
  });
  assert.equal(JSON.parse(String(t.payloads("decoded")[0]?.body)).got, "한글");

  await t.request(lambda, "handle", { event: { rawPath: "/bytes", requestContext: { http: { method: "GET" } } }, reply: t.replyTo("bytes") });
  assert.equal(t.payloads("bytes")[0]?.isBase64Encoded, true);
  assert.equal(Buffer.from(String(t.payloads("bytes")[0]?.body), "base64").toString("utf8"), "AB");
  assert.deepEqual(t.errors, []);
});
