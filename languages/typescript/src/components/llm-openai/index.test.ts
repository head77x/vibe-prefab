// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "../../framework/component.js";
import { createTestProgram } from "../../framework/testing.js";
import { runLlmConformance } from "../../interfaces/llm.testkit.js";
import { parseToolCallsInText } from "../../interfaces/llm.js";
import { HttpMemory } from "../http-memory/index.js";
import { LlmOpenai } from "./index.js";

/** A stand-in OpenAI-compatible server: answers /v1/chat/completions like a small local model would. */
class FakeApi extends Component {
  /** Write tool calls as <tool_call> text (as mlx_lm.server may) instead of tool_calls. */
  inText = false;
  bodies: Record<string, unknown>[] = [];
  onRequest({ id, path, body, headers }: { id: string; path: string; body: string; headers: Record<string, string> }): void {
    const request = JSON.parse(body) as { messages: { role: string; content: string; tool_calls?: unknown[] }[]; tools?: unknown[] };
    this.bodies.push({ ...request, path, auth: headers.authorization ?? "" });
    const last = request.messages.at(-1);
    const message =
      last?.role === "tool"
        ? { role: "assistant", content: `<think>easy</think>The sum is ${last.content}.` }
        : this.inText
          ? { role: "assistant", content: 'Sure.\n<tool_call>\n{"name": "add", "arguments": {"a": 2, "b": 3}}\n</tool_call>' }
          : { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "add", arguments: '{"a":2,"b":3}' } }] };
    this.send({ thing: "net", component: "http" }, "respond", { id, body: { model: "qwen3-1.7b", choices: [{ message }] } });
  }
}

const things = (inText: boolean, bodies: Record<string, unknown>[] = []) => [
  { id: "api", components: [{ key: "api", type: FakeApi, props: { inText, bodies } }] },
  { id: "net", components: [{ key: "http", type: HttpMemory, props: { onRequest: { thing: "api", component: "api", action: "onRequest" } } }] },
];

runLlmConformance("llm-openai (tool_calls)", LlmOpenai, () => ({ props: { baseUrl: "http://llm.test/v1", model: "qwen3" }, things: things(false) }));
runLlmConformance("llm-openai (<tool_call> in the text)", LlmOpenai, () => ({ props: { baseUrl: "http://llm.test/v1" }, things: things(true) }));

test("llm-openai: sends the OpenAI format (tools as functions, tool_calls and tool messages back), with a bearer key", async () => {
  const bodies: Record<string, unknown>[] = [];
  const t = createTestProgram([...things(false, bodies), { id: "m", components: [{ key: "llm", type: LlmOpenai, props: { baseUrl: "http://llm.test/v1/", model: "qwen3", apiKey: "k" } }] }]);
  const messages = [
    { role: "user", content: "2+3?" },
    { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "add", arguments: { a: 2, b: 3 } }] },
    { role: "tool", toolCallId: "c1", name: "add", content: "5" },
  ];
  await t.request({ thing: "m", component: "llm" }, "chat", { messages, tools: [{ name: "add", description: "Add.", parameters: { type: "object" } }], reply: t.replyTo("a") });
  assert.deepEqual(bodies[0], {
    model: "qwen3",
    messages: [
      { role: "user", content: "2+3?" },
      { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "add", arguments: '{"a":2,"b":3}' } }] },
      { role: "tool", content: "5", tool_call_id: "c1", name: "add" },
    ],
    tools: [{ type: "function", function: { name: "add", description: "Add.", parameters: { type: "object" } } }],
    temperature: 0.2,
    max_tokens: 2048,
    stream: false,
    path: "/v1/chat/completions",
    auth: "Bearer k",
  });
  assert.deepEqual((t.payloads("a")[0] as { message: unknown }).message, { role: "assistant", content: "The sum is 5.", toolCalls: [] });
});

test("llm-openai: no server or a bad answer comes back as an error", async () => {
  const t = createTestProgram([
    { id: "net", components: [{ key: "http", type: HttpMemory, props: { routes: [{ path: "/v1/chat/completions", status: 500, body: "overloaded" }] } }] },
    { id: "m", components: [{ key: "llm", type: LlmOpenai, props: { baseUrl: "http://llm.test/v1" } }] },
  ]);
  await t.request({ thing: "m", component: "llm" }, "chat", { messages: [{ role: "user", content: "hi" }], reply: t.replyTo("a") });
  assert.match(String((t.payloads("a")[0] as { error: string }).error), /answered 500: overloaded/);
});

test("parseToolCallsInText: several calls, string arguments, broken blocks kept as text", () => {
  const text = '<think>plan</think>Here.<tool_call>{"name":"a","arguments":{"x":1}}</tool_call><tool_call>{"name":"b","arguments":"{\\"y\\":2}"}</tool_call><tool_call>{oops}</tool_call>';
  assert.deepEqual(parseToolCallsInText(text, "t"), {
    content: "Here.<tool_call>{oops}</tool_call>",
    toolCalls: [
      { id: "t1", name: "a", arguments: { x: 1 } },
      { id: "t2", name: "b", arguments: { y: 2 } },
    ],
  });
});
