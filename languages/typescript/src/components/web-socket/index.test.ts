// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { WebSocketClient } from "./index.js";

/** A stand-in WebSocket: opens soon, echoes what it is sent, and can be dropped. */
class FakeSocket {
  static last: FakeSocket | null = null;
  readyState = 0;
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number; reason: string; wasClean: boolean }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.last = this;
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.({});
    }, 1);
  }
  send(data: string): void {
    setTimeout(() => this.onmessage?.({ data: `echo: ${data}` }), 1);
  }
  close(code = 1000, reason = ""): void {
    this.readyState = 3;
    setTimeout(() => this.onclose?.({ code, reason, wasClean: code === 1000 }), 1);
  }
}

const settle = () => new Promise((r) => setTimeout(r, 20));

test("web-socket: opens, sends, receives, closes, and reconnects after a drop", async () => {
  const original = (globalThis as { WebSocket?: unknown }).WebSocket;
  (globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket;
  try {
    const t = createTestProgram([{ id: "ws", components: [{ key: "ws", type: WebSocketClient, props: { url: "wss://echo.test", active: true, autoReconnect: true, reconnectDelay: 5, onOpen: PROBE, onMessage: PROBE, onClose: PROBE, onError: PROBE } }] }]);
    const WS = { thing: "ws", component: "ws" };
    await t.request(WS, "sendText", { text: "too early" });
    assert.equal(t.payloads("onError")[0]?.error, "not connected");
    await settle();
    await t.request(WS, "sendText", { text: "hello" });
    await settle();
    await t.program.whenIdle();
    assert.deepEqual(t.payloads("onOpen"), [{ sender: "ws", url: "wss://echo.test" }]);
    assert.deepEqual(t.payloads("onMessage"), [{ sender: "ws", data: "echo: hello" }]);
    FakeSocket.last?.close(1006, "lost");
    await settle();
    await settle();
    await t.program.whenIdle();
    assert.equal(t.payloads("onClose")[0]?.code, 1006);
    assert.equal(t.payloads("onOpen").length, 2);
    await t.request(WS, "close", {});
    await settle();
    await t.program.whenIdle();
    await t.request(WS, "getState", { reply: t.replyTo("state") });
    assert.equal(t.payloads("state")[0]?.state, "closed");
    assert.equal(t.payloads("onOpen").length, 2);
  } finally {
    (globalThis as { WebSocket?: unknown }).WebSocket = original;
  }
});
