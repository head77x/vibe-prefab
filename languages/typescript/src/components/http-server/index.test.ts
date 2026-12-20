// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { createTestProgram } from "../../framework/testing.js";
import { HttpServer } from "./index.js";

class Api extends Component {
  onRequest({ id, method, path, body }: { id: string; method: string; path: string; body: string }): void {
    this.send({ thing: "server", component: "server" }, "respond", { id, status: 201, body: { method, path, got: body } });
  }
}

test("http-server: routes, onRequest with respond, CORS, and close", async () => {
  const t = createTestProgram([
    { id: "api", components: [{ key: "api", type: Api }] },
    { id: "server", components: [{ key: "server", type: HttpServer, props: { routes: [{ path: "/hello", body: "hi" }], onRequest: { thing: "api", component: "api" }, onListening: { thing: "probe", component: "probe" } } }] },
  ]);
  await t.program.whenIdle();
  const url = String(t.payloads("onListening")[0]?.url);
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  const hello = await fetch(`${url}/hello`);
  assert.deepEqual([hello.status, await hello.text(), hello.headers.get("access-control-allow-origin")], [200, "hi", "*"]);
  const posted = await fetch(`${url}/orders`, { method: "POST", body: "x=1" });
  assert.equal(posted.status, 201);
  assert.deepEqual(await posted.json(), { method: "POST", path: "/orders", got: "x=1" });
  const preflight = await fetch(`${url}/orders`, { method: "OPTIONS" });
  assert.equal(preflight.status, 204);
  await t.request({ thing: "server", component: "server" }, "close", { reply: t.replyTo("closed") });
  assert.deepEqual(t.payloads("closed"), [{ closed: true }]);
  await assert.rejects(fetch(`${url}/hello`));
});
