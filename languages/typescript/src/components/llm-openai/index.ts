// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { HttpResponse } from "../../interfaces/http.js";
import { type LlmChatRequest, type LlmMessage, type LlmToolCall, parseToolCallsInText } from "../../interfaces/llm.js";

type OpenAiMessage = { role: string; content?: string | null; tool_calls?: { id?: string; type?: string; function: { name: string; arguments: string | Record<string, unknown> } }[]; tool_call_id?: string; name?: string };

/**
 * A language model behind an OpenAI-compatible chat API (implements llm): a local mlx_lm.server
 * (http://127.0.0.1:8080/v1), llama.cpp's server, Ollama (http://127.0.0.1:11434/v1), or a hosted API. It
 * posts to /chat/completions through an http component, so it works in browsers and Node and tests use
 * http-memory. Tool calls come from the API's tool_calls, or from <tool_call> blocks in the text when the
 * server leaves them there.
 *
 * @implements llm
 * @tags ai, llm
 */
export class LlmOpenai extends Component {
  /** The API's base URL (…/v1). */
  baseUrl = "http://127.0.0.1:8080/v1";
  /** The model name the server knows (mlx_lm.server: the model path or repo; Ollama: e.g. qwen3:1.7b). */
  model = "";
  /** Sent as a bearer token when set (local servers need none). */
  apiKey = "";
  /** Milliseconds to wait for an answer. */
  timeout = 120000;
  /** Default sampling temperature. */
  temperature = 0.2;
  /** Default most tokens to generate. */
  maxTokens = 2048;
  /** The http component that carries the requests. */
  http: Address = { thing: "net", component: "http" };

  #next = 1;

  /** Change the server, model or key. */
  setProps({ baseUrl, model, apiKey }: { baseUrl?: string; model?: string; apiKey?: string }): void {
    if (baseUrl !== undefined) this.baseUrl = baseUrl;
    if (model !== undefined) this.model = model;
    if (apiKey !== undefined) this.apiKey = apiKey;
  }

  /**
   * Send a conversation; answer the model's next message.
   * @replies message: object - { role, content, toolCalls }.
   * @replies model: string - The model that answered.
   */
  chat({ messages, tools, temperature, maxTokens, reply }: LlmChatRequest): void {
    const body = {
      ...(this.model ? { model: this.model } : {}),
      messages: messages.map(toOpenAi),
      ...(tools?.length ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })) } : {}),
      temperature: temperature ?? this.temperature,
      max_tokens: maxTokens ?? this.maxTokens,
      stream: false,
    };
    this.send(this.http, "request", {
      method: "POST",
      url: `${this.baseUrl.replace(/\/$/, "")}/chat/completions`,
      headers: { "content-type": "application/json", ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}) },
      body: JSON.stringify(body),
      timeout: this.timeout,
      reply: this.replyTo("onAnswer", reply ?? null),
    });
  }

  /** From http: the API's answer. */
  onAnswer({ status, body, error, context }: Partial<HttpResponse> & { error?: string; context: Reply | null }): void {
    const answer = (payload: Record<string, unknown>) => this.reply(context ?? undefined, payload);
    if (error) return answer({ error: `No answer from ${this.baseUrl}: ${error}` });
    if (status !== 200) return answer({ error: `${this.baseUrl} answered ${status}: ${String(body).slice(0, 300)}` });
    let data: { model?: string; choices?: { message?: OpenAiMessage }[] };
    try {
      data = JSON.parse(String(body)) as typeof data;
    } catch {
      return answer({ error: "The answer is not JSON." });
    }
    const message = data.choices?.[0]?.message;
    if (!message) return answer({ error: "The answer has no message." });
    const prefix = `call${this.#next++}_`;
    let toolCalls: LlmToolCall[] = [];
    for (const [i, call] of (message.tool_calls ?? []).entries()) {
      let args: Record<string, unknown> = {};
      try {
        args = typeof call.function.arguments === "string" ? ((JSON.parse(call.function.arguments || "{}") as Record<string, unknown>) ?? {}) : call.function.arguments;
      } catch {
        return answer({ error: `The model's call of ${call.function.name} has arguments that are not JSON: ${String(call.function.arguments).slice(0, 200)}` });
      }
      toolCalls.push({ id: call.id ?? `${prefix}${i + 1}`, name: call.function.name, arguments: args });
    }
    const parsed = parseToolCallsInText(message.content ?? "", prefix);
    if (toolCalls.length === 0) toolCalls = parsed.toolCalls;
    answer({ message: { role: "assistant", content: parsed.content, toolCalls }, ...(data.model ? { model: data.model } : {}) });
  }
}

function toOpenAi(m: LlmMessage): OpenAiMessage {
  if (m.role === "assistant") {
    return {
      role: "assistant",
      content: m.content,
      ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.arguments) } })) } : {}),
    };
  }
  if (m.role === "tool") return { role: "tool", content: m.content, tool_call_id: m.toolCallId, ...(m.name ? { name: m.name } : {}) };
  return { role: m.role, content: m.content };
}

export default LlmOpenai;
