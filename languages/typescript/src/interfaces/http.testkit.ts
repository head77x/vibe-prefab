// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram } from "../framework/testing.js";
import type { HttpRoute } from "./http.js";

/** The routes a server under test must serve (give them to http-memory or http-server). */
export const CONFORMANCE_ROUTES: HttpRoute[] = [
  { path: "/echo", echo: true },
  { path: "/items/:id", method: "GET", body: { ok: true } },
  { path: "/missing", status: 404, body: "not found" },
  { path: "/bytes", body: Uint8Array.from({ length: 10 }, (_, i) => i * 3) },
];

/**
 * Shared conformance tests for the http interface. setup gives the component's props and the base URL where
 * CONFORMANCE_ROUTES are served, and a close function.
 */
export function runHttpConformance(name: string, type: ComponentClass, setup: () => Promise<{ props: Record<string, unknown>; base: string; close: () => Promise<void> }>): void {
  const run = async (body: (ask: (payload: Record<string, unknown>) => Promise<Record<string, unknown>>, base: string) => Promise<void>) => {
    const env = await setup();
    const t = createTestProgram([{ id: "net", components: [{ key: "http", type, props: env.props }] }]);
    let n = 0;
    const ask = async (payload: Record<string, unknown>) => {
      const action = `r${n++}`;
      await t.request({ thing: "net", component: "http" }, "request", { ...payload, reply: t.replyTo(action) });
      return t.payloads(action)[0] as Record<string, unknown>;
    };
    try {
      await body(ask, env.base);
    } finally {
      t.program.end();
      await env.close();
    }
  };

  test(`${name}: GET with query and headers`, () =>
    run(async (ask, base) => {
      const r = await ask({ url: `${base}/echo?a=1&b=two`, headers: { "X-Test": "yes" } });
      assert.equal(r.status, 200);
      assert.equal(r.ok, true);
      assert.match(String((r.headers as Record<string, string>)["content-type"]), /application\/json/);
      const echo = JSON.parse(String(r.body)) as { method: string; path: string; query: Record<string, string>; headers: Record<string, string> };
      assert.equal(echo.method, "GET");
      assert.equal(echo.path, "/echo");
      assert.deepEqual(echo.query, { a: "1", b: "two" });
      assert.equal(echo.headers["x-test"], "yes");
    }));

  test(`${name}: POST sends the body; route parameters match`, () =>
    run(async (ask, base) => {
      const r = await ask({ method: "POST", url: `${base}/echo`, headers: { "content-type": "application/json" }, body: '{"n":1}' });
      const echo = JSON.parse(String(r.body)) as { method: string; body: string };
      assert.deepEqual([echo.method, echo.body], ["POST", '{"n":1}']);
      const item = await ask({ url: `${base}/items/7` });
      assert.deepEqual(JSON.parse(String(item.body)), { ok: true });
    }));

  test(`${name}: error statuses are responses; bad URLs are errors`, () =>
    run(async (ask, base) => {
      const r = await ask({ url: `${base}/missing` });
      assert.deepEqual([r.status, r.ok, r.body], [404, false, "not found"]);
      const bad = await ask({ url: "not a url" });
      assert.equal(typeof bad.error, "string");
      assert.equal(bad.status, undefined);
    }));

  test(`${name}: binary bodies as bytes, and byte ranges`, () =>
    run(async (ask, base) => {
      const whole = await ask({ url: `${base}/bytes`, responseType: "bytes" });
      assert.equal(whole.status, 200);
      assert.ok(whole.bytes instanceof Uint8Array);
      assert.deepEqual([...(whole.bytes as Uint8Array)], [0, 3, 6, 9, 12, 15, 18, 21, 24, 27]);
      const part = await ask({ url: `${base}/bytes`, headers: { range: "bytes=2-4" }, responseType: "bytes" });
      assert.deepEqual([part.status, [...(part.bytes as Uint8Array)], (part.headers as Record<string, string>)["content-range"]], [206, [6, 9, 12], "bytes 2-4/10"]);
      const tail = await ask({ url: `${base}/bytes`, headers: { range: "bytes=8-" }, responseType: "bytes" });
      assert.deepEqual([...(tail.bytes as Uint8Array)], [24, 27]);
      const past = await ask({ url: `${base}/bytes`, headers: { range: "bytes=10-" }, responseType: "bytes" });
      assert.equal(past.status, 416);
      const text = await ask({ url: `${base}/missing`, responseType: "bytes" });
      assert.deepEqual([...(text.bytes as Uint8Array)], [...new TextEncoder().encode("not found")], "text bodies come as their UTF-8 bytes");
    }));
}
