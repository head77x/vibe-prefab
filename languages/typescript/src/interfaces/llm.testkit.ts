// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import type { ThingSpec } from "../framework/program.js";
import { createTestProgram } from "../framework/testing.js";
import type { LlmChatAnswer, LlmTool } from "./llm.js";

/** The tool the conformance conversation offers. */
export const CONFORMANCE_TOOL: LlmTool = { name: "add", description: "Add two numbers.", parameters: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } }, required: ["a", "b"] } };

/**
 * Shared conformance tests for the llm interface. The model under test must behave like this: asked
 * "What is 2 + 3? Use the add tool.", it calls add { a: 2, b: 3 }; given the tool's answer "5", it says a text
 * that contains 5 and calls nothing. setup gives the component's props and any Things it needs (a server).
 */
export function runLlmConformance(name: string, type: ComponentClass, setup: () => { props: Record<string, unknown>; things?: ThingSpec[] }): void {
  test(`${name}: calls a tool, then answers with its result`, async () => {
    const env = setup();
    const t = createTestProgram([...(env.things ?? []), { id: "model", components: [{ key: "llm", type, props: env.props }] }]);
    const LLM = { thing: "model", component: "llm" };
    const messages: unknown[] = [{ role: "system", content: "You can add numbers with the add tool." }, { role: "user", content: "What is 2 + 3? Use the add tool." }];
    await t.request(LLM, "chat", { messages, tools: [CONFORMANCE_TOOL], reply: t.replyTo("first") });
    const first = t.payloads("first")[0] as LlmChatAnswer;
    assert.equal(first.error, undefined);
    assert.equal(first.message.role, "assistant");
    assert.equal(first.message.toolCalls.length, 1);
    const call = first.message.toolCalls[0];
    assert.equal(call?.name, "add");
    assert.deepEqual(call?.arguments, { a: 2, b: 3 });
    assert.equal(typeof call?.id, "string");
    messages.push(first.message, { role: "tool", toolCallId: call?.id, name: "add", content: "5" });
    await t.request(LLM, "chat", { messages, tools: [CONFORMANCE_TOOL], reply: t.replyTo("second") });
    const second = t.payloads("second")[0] as LlmChatAnswer;
    assert.deepEqual(second.message.toolCalls, []);
    assert.match(second.message.content, /5/);
    t.program.send(LLM, "setProps", { model: "other" });
    await t.program.whenIdle();
    t.program.end();
  });
}
