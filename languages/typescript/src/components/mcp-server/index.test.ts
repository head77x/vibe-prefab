// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { McpServer } from "./index.js";

test("mcp-server: initialize, tools/list, tools/call through onCall and respond, errors", async () => {
  const input = new PassThrough();
  const lines: Record<string, unknown>[] = [];
  const output = { write: (text: string) => lines.push(...text.trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>)) };
  const tools = [{ name: "add", description: "Add two numbers.", inputSchema: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } } } }];
  const t = createTestProgram([{ id: "mcp", components: [{ key: "mcp", type: McpServer, props: { name: "test", instructions: "Use add.", tools, input, output, onCall: PROBE, onReady: PROBE } }] }]);
  await t.program.whenIdle();
  const ask = async (message: Record<string, unknown>) => {
    input.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    await new Promise((r) => setTimeout(r, 5));
    await t.program.whenIdle();
  };
  await ask({ id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", clientInfo: { name: "client" }, capabilities: {} } });
  assert.deepEqual(lines[0], { jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-03-26", capabilities: { tools: { listChanged: true } }, serverInfo: { name: "test", version: "0.1.0" }, instructions: "Use add." } });
  await ask({ method: "notifications/initialized" });
  assert.equal(t.payloads("onReady")[0]?.client, "client");
  await ask({ id: 2, method: "tools/list" });
  assert.deepEqual((lines[1]?.result as { tools: unknown[] }).tools, tools);
  await ask({ id: "x", method: "tools/call", params: { name: "add", arguments: { a: 2, b: 3 } } });
  const call = t.payloads("onCall")[0] as { id: string; name: string; arguments: { a: number; b: number } };
  assert.deepEqual([call.name, call.arguments], ["add", { a: 2, b: 3 }]);
  t.program.send({ thing: "mcp", component: "mcp" }, "respond", { id: call.id, result: { sum: 5 } });
  await t.program.whenIdle();
  assert.deepEqual(lines[2], { jsonrpc: "2.0", id: "x", result: { content: [{ type: "text", text: JSON.stringify({ sum: 5 }, null, 2) }], structuredContent: { sum: 5 } } });
  await ask({ id: 4, method: "tools/call", params: { name: "add", arguments: {} } });
  t.program.send({ thing: "mcp", component: "mcp" }, "respond", { id: (t.payloads("onCall")[1] as { id: string }).id, error: "a and b are needed." });
  await t.program.whenIdle();
  assert.deepEqual(lines[3], { jsonrpc: "2.0", id: 4, result: { content: [{ type: "text", text: "a and b are needed." }], isError: true } });
  await ask({ id: 5, method: "tools/call", params: { name: "nope" } });
  await ask({ id: 6, method: "resources/list" });
  await ask({ id: 7, method: "ping" });
  assert.deepEqual(lines.slice(4).map((l) => (l.error as { code: number } | undefined)?.code ?? l.result), [-32602, -32601, {}]);
  input.write("{not json\n");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((lines.at(-1)?.error as { code: number }).code, -32700);
  t.program.send({ thing: "mcp", component: "mcp" }, "setTools", { tools: [] });
  await t.program.whenIdle();
  assert.equal(lines.at(-1)?.method, "notifications/tools/list_changed");
});
