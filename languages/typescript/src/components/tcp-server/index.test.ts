// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { connect } from "node:net";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { TcpServer } from "./index.js";

test("tcp-server: raw mode, a plain socket client, and close", async () => {
  const t = createTestProgram([{ id: "server", components: [{ key: "server", type: TcpServer, props: { mode: "raw", onListening: PROBE, onData: PROBE } }] }]);
  await t.program.whenIdle();
  const port = Number(t.payloads("onListening")[0]?.port);
  const socket = connect({ port, host: "127.0.0.1" });
  await new Promise((r) => socket.once("connect", r));
  socket.write("abc");
  for (let i = 0; i < 50 && t.payloads("onData").length === 0; i++) {
    await new Promise((r) => setTimeout(r, 10));
    await t.program.whenIdle();
  }
  assert.deepEqual(t.payloads("onData")[0]?.text, "abc");
  const closed = new Promise((r) => socket.once("close", r));
  await t.request({ thing: "server", component: "server" }, "close", { reply: t.replyTo("closed") });
  await closed;
  assert.deepEqual(t.payloads("closed"), [{ closed: true }]);
});
