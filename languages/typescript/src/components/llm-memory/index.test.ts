// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runLlmConformance } from "../../interfaces/llm.testkit.js";
import { LlmMemory } from "./index.js";

runLlmConformance("llm-memory", LlmMemory, () => ({
  props: { script: [{ match: "2 \\+ 3", toolCalls: [{ name: "add", arguments: { a: 2, b: 3 } }] }, { match: "^5$", content: "2 + 3 = 5." }] },
}));

test("llm-memory: keeps what it was asked; with no step left it answers Done.", async () => {
  const received: unknown[] = [];
  const t = createTestProgram([{ id: "m", components: [{ key: "llm", type: LlmMemory, props: { received } }] }]);
  await t.request({ thing: "m", component: "llm" }, "chat", { messages: [{ role: "user", content: "hi" }], tools: [{ name: "x", description: "", parameters: {} }], reply: t.replyTo("a") });
  assert.equal((t.payloads("a")[0] as { message: { content: string } }).message.content, "Done.");
  assert.deepEqual(received, [{ messages: [{ role: "user", content: "hi" }], tools: ["x"] }]);
});
