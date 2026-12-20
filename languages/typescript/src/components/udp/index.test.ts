// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Udp } from "./index.js";

test("udp: two sockets send datagrams to each other", async () => {
  const t = createTestProgram([
    { id: "a", components: [{ key: "udp", type: Udp, props: { onListening: { thing: "probe", component: "probe", action: "aPort" }, onData: { thing: "probe", component: "probe", action: "aGot" } } }] },
    { id: "b", components: [{ key: "udp", type: Udp, props: { onListening: { thing: "probe", component: "probe", action: "bPort" }, onData: { thing: "probe", component: "probe", action: "bGot" } } }] },
  ]);
  await t.program.whenIdle();
  const [a, b] = [Number(t.payloads("aPort")[0]?.port), Number(t.payloads("bPort")[0]?.port)];
  await t.request({ thing: "a", component: "udp" }, "sendText", { port: b, text: "ping" });
  for (let i = 0; i < 50 && t.payloads("bGot").length === 0; i++) await new Promise((r) => setTimeout(r, 10)).then(() => t.program.whenIdle());
  assert.deepEqual(t.payloads("bGot")[0], { sender: "b", text: "ping", host: "127.0.0.1", port: a });
  await t.request({ thing: "b", component: "udp" }, "sendText", { port: a, text: "pong" });
  for (let i = 0; i < 50 && t.payloads("aGot").length === 0; i++) await new Promise((r) => setTimeout(r, 10)).then(() => t.program.whenIdle());
  assert.equal(t.payloads("aGot")[0]?.text, "pong");
  t.program.end();
});
