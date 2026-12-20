// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { TcpServer } from "../tcp-server/index.js";
import { TcpClient, takeLines } from "./index.js";

class Upper extends Component {
  onData({ connection, text }: { connection: string; text: string }): void {
    this.send({ thing: "server", component: "server" }, "sendText", { connection, text: text.toUpperCase() });
  }
}

const until = async (t: ReturnType<typeof createTestProgram>, test: () => boolean) => {
  for (let i = 0; i < 100 && !test(); i++) {
    await new Promise((r) => setTimeout(r, 10));
    await t.program.whenIdle();
  }
};

test("tcp: lines are split across chunks", () => {
  assert.deepEqual(takeLines("a\r\nb\nc"), { lines: ["a", "b"], rest: "c" });
});

test("tcp-client and tcp-server: connect, talk in lines, broadcast, disconnect", async () => {
  const t = createTestProgram([
    { id: "upper", components: [{ key: "upper", type: Upper }] },
    { id: "server", components: [{ key: "server", type: TcpServer, props: { onListening: PROBE, onConnect: { ...PROBE, action: "serverConnect" }, onData: { thing: "upper", component: "upper" }, onDisconnect: { ...PROBE, action: "serverGone" } } }] },
  ]);
  await t.program.whenIdle();
  const port = Number(t.payloads("onListening")[0]?.port);
  t.program.addThing({ id: "client", components: [{ key: "client", type: TcpClient, props: { port, active: true, onConnected: PROBE, onData: PROBE, onDisconnected: PROBE } }] });
  await t.program.whenIdle();
  await until(t, () => t.payloads("serverConnect").length > 0);
  assert.equal(t.payloads("onConnected")[0]?.port, port);
  await t.request({ thing: "client", component: "client" }, "sendText", { text: "hello" });
  await t.request({ thing: "client", component: "client" }, "sendText", { text: "delphi" });
  await until(t, () => t.payloads("onData").length >= 2);
  assert.deepEqual(t.payloads("onData").map((p) => p.text), ["HELLO", "DELPHI"]);
  await t.request({ thing: "server", component: "server" }, "sendAll", { text: "bye" });
  await until(t, () => t.payloads("onData").length >= 3);
  assert.equal(t.payloads("onData")[2]?.text, "bye");
  await t.request({ thing: "client", component: "client" }, "disconnect");
  await until(t, () => t.payloads("serverGone").length > 0 && t.payloads("onDisconnected").length > 0);
  assert.equal(t.payloads("serverGone")[0]?.connection, t.payloads("serverConnect")[0]?.connection);
  t.program.end();
  await t.program.whenIdle();
});

test("tcp-client: connection failures are reported", async () => {
  const t = createTestProgram([{ id: "client", components: [{ key: "client", type: TcpClient, props: { port: 1, onError: PROBE } }] }]);
  await t.request({ thing: "client", component: "client" }, "connect", { reply: t.replyTo("c") });
  assert.match(String(t.payloads("c")[0]?.error), /ECONNREFUSED/);
  await t.request({ thing: "client", component: "client" }, "sendText", { text: "x" });
  assert.equal(t.payloads("onError").at(-1)?.error, "not connected");
});
