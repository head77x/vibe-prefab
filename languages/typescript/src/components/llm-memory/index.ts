// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import type { LlmChatRequest, LlmMessage, LlmToolCall } from "../../interfaces/llm.js";

/** One scripted answer: given when the last user or tool message matches (or always, without match). */
export type LlmScriptStep = { match?: string; content?: string; toolCalls?: { name: string; arguments: Record<string, unknown> }[] };

/**
 * A scripted language model (implements llm), for tests and demos: each chat takes the first unused step of
 * the script whose match (a regular expression) finds the last user or tool message, and answers its text and
 * tool calls. With no step left it answers "Done." Every request is kept in received.
 *
 * @implements llm
 * @tags ai, llm, test
 */
export class LlmMemory extends Component {
  /** The answers, in order. */
  script: LlmScriptStep[] = [];
  /** Every request, for checks. */
  received: { messages: LlmMessage[]; tools: string[] }[] = [];
  /** The name it answers as. */
  model = "llm-memory";

  #used = new Set<number>();
  #next = 1;

  /** Only the model name means something here. */
  setProps({ model }: { baseUrl?: string; model?: string; apiKey?: string }): void {
    if (model) this.model = model;
  }

  /**
   * Answer the next scripted step.
   * @replies message: object - { role, content, toolCalls }.
   * @replies model: string - Its model name.
   */
  chat({ messages, tools, reply }: LlmChatRequest): void {
    this.received.push({ messages: structuredClone(messages), tools: (tools ?? []).map((t) => t.name) });
    const last = [...messages].reverse().find((m) => m.role === "user" || m.role === "tool")?.content ?? "";
    const index = this.script.findIndex((step, i) => !this.#used.has(i) && (!step.match || new RegExp(step.match, "i").test(last)));
    const step = index >= 0 ? this.script[index] : undefined;
    if (index >= 0) this.#used.add(index);
    const toolCalls: LlmToolCall[] = (step?.toolCalls ?? []).map((c) => ({ id: `m${this.#next++}`, name: c.name, arguments: structuredClone(c.arguments) }));
    this.reply(reply, { message: { role: "assistant", content: step?.content ?? (step ? "" : "Done."), toolCalls }, model: this.model });
  }
}

export default LlmMemory;
