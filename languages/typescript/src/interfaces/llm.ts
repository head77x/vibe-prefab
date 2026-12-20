// SPDX-License-Identifier: Apache-2.0
import type { Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * llm: a language model that chats and calls tools (function calling). Implementations: llm-openai (any
 * OpenAI-compatible server: a local mlx_lm.server, llama.cpp server or Ollama, or a hosted API) and
 * llm-memory (scripted answers, for tests and demos). A failure without an answer (no server, timeout, a
 * reply that is not understood) answers { error }.
 */

/** A tool the model may call: its name, what it does, and a JSON Schema of its arguments. */
export type LlmTool = { name: string; description: string; parameters: Record<string, unknown> };
/** A call the model asks for. id ties the tool's answer (a "tool" message) to it. */
export type LlmToolCall = { id: string; name: string; arguments: Record<string, unknown> };
/** One message of a conversation. */
export type LlmMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: LlmToolCall[] }
  | { role: "tool"; content: string; toolCallId: string; name?: string };
export type LlmChatRequest = { messages: LlmMessage[]; tools?: LlmTool[]; temperature?: number; maxTokens?: number; reply?: Reply };
/** The model's answer: its message (text, tool calls, or both). */
export type LlmChatAnswer = { message: { role: "assistant"; content: string; toolCalls: LlmToolCall[] }; model?: string; error?: string };

/**
 * Tool calls written in the text, as models of the Qwen and Hermes families do when the server does not parse
 * them: <tool_call>{"name": …, "arguments": …}</tool_call>. Returns the calls and the text without them (and
 * without <think> blocks).
 */
export function parseToolCallsInText(text: string, idPrefix = "call"): { content: string; toolCalls: LlmToolCall[] } {
  const toolCalls: LlmToolCall[] = [];
  let content = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  content = content.replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, (whole, body: string) => {
    try {
      const parsed = JSON.parse(body) as { name?: unknown; arguments?: unknown };
      if (typeof parsed.name !== "string") return whole;
      const args = typeof parsed.arguments === "string" ? (JSON.parse(parsed.arguments) as Record<string, unknown>) : ((parsed.arguments ?? {}) as Record<string, unknown>);
      toolCalls.push({ id: `${idPrefix}${toolCalls.length + 1}`, name: parsed.name, arguments: args });
      return "";
    } catch {
      return whole;
    }
  });
  return { content: content.trim(), toolCalls };
}

const reply = { type: "Reply", description: "Where to send the answer." };

export const llmInterface: InterfaceDefinition = {
  name: "llm",
  description: "A language model that chats and calls tools. Answers the model's message (text and tool calls); failures without an answer reply { error }.",
  actions: {
    chat: {
      description: "Send a conversation (and the tools the model may call); answer the model's next message.",
      payload: {
        messages: { type: "LlmMessage[]", description: "The conversation: system, user, assistant (with toolCalls) and tool (with toolCallId) messages.", required: true },
        tools: { type: "LlmTool[]", description: "Tools the model may call." },
        temperature: { type: "number", description: "Sampling temperature." },
        maxTokens: { type: "number", description: "Most tokens to generate." },
        reply: { ...reply, required: true },
      },
      replies: {
        message: { type: "{ role, content, toolCalls }", description: "The model's message; toolCalls is empty when it calls none." },
        model: { type: "string", description: "The model that answered." },
        error: { type: "string", description: "Set instead when there is no answer." },
      },
    },
    setProps: {
      description: "Change where the model is and which one; an implementation ignores what it does not use.",
      payload: {
        baseUrl: { type: "string", description: "The server's base URL." },
        model: { type: "string", description: "The model's name." },
        apiKey: { type: "string", description: "A key, when the server needs one." },
      },
    },
  },
};
