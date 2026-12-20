// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { takeLines } from "../tcp-client/index.js";

/** A tool as MCP lists it: its name, what it does, and a JSON Schema of its arguments. */
export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown> };
/** Where text goes out (process.stdout by default). */
export type McpOutput = { write(text: string): unknown };
/** Where requests come in (process.stdin by default). */
export type McpInput = { on(event: "data", listener: (chunk: unknown) => void): unknown; on(event: "end", listener: () => void): unknown; setEncoding?(encoding: "utf8"): unknown };

type RpcId = string | number | null;
type Rpc = { jsonrpc?: string; id?: RpcId; method?: string; params?: Record<string, unknown> };

/** The protocol version answered when a client asks for none. */
const PROTOCOL = "2025-06-18";

/**
 * A Model Context Protocol server over stdio, in Node.js: AI agents (Claude Code, Hermes Agent, any MCP client)
 * start the program and call its tools. Requests are JSON-RPC, one per line. initialize, ping and tools/list
 * are answered here; each tools/call goes to onCall, and respond answers it (a result, or an error the agent
 * reads and can fix). Nothing else may write to stdout.
 *
 * @platform node
 * @tags ai, mcp, server, node
 */
export class McpServer extends Component {
  /** The server's name, told to clients at initialize. */
  name = "prefab";
  version = "0.1.0";
  /** How to use the tools, told to clients at initialize. */
  instructions = "";
  /** The tools. */
  tools: McpTool[] = [];
  /** Each tool call: { sender, id, name, arguments }. Answer with respond. */
  onCall: Handler | null = null;
  /** Sent when the client says it is ready (notifications/initialized): { sender, client }. */
  onReady: Handler | null = null;
  /** Sent when the input ends (the client went away): { sender }. */
  onClosed: Handler | null = null;
  /** The stream requests come from; null means process.stdin. */
  input: McpInput | null = null;
  /** Where answers go; null means process.stdout. */
  output: McpOutput | null = null;

  #pending = new Map<string, RpcId>();
  #next = 1;
  #client = "";

  start(): void {
    const input = this.input ?? (process.stdin as unknown as McpInput);
    input.setEncoding?.("utf8");
    let buffer = "";
    input.on("data", (chunk) => {
      const { lines, rest } = takeLines(buffer + String(chunk));
      buffer = rest;
      for (const line of lines) if (line.trim()) this.#receive(line);
    });
    input.on("end", () => this.#emit(this.onClosed, "onClosed", {}));
  }

  /**
   * Answer a tool call (id from onCall): a result (text or JSON), or an error message for the agent.
   */
  respond({ id, result, error }: { id: string; result?: unknown; error?: string }): void {
    if (!this.#pending.has(id)) return;
    const rpcId = this.#pending.get(id) as RpcId;
    this.#pending.delete(id);
    const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));
    if (error !== undefined) return this.#write({ jsonrpc: "2.0", id: rpcId, result: { content: [{ type: "text", text: error }], isError: true } });
    const structured = result && typeof result === "object" && !Array.isArray(result) ? { structuredContent: result } : {};
    this.#write({ jsonrpc: "2.0", id: rpcId, result: { content: [{ type: "text", text: text(result ?? "") }], ...structured } });
  }

  /** Change the tools; clients are told the list changed. */
  setTools({ tools }: { tools: McpTool[] }): void {
    this.tools = tools;
    this.#write({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
  }

  #receive(line: string): void {
    let message: Rpc;
    try {
      message = JSON.parse(line) as Rpc;
    } catch {
      return this.#write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
    const { id, method, params = {} } = message;
    if (id === undefined) {
      // A notification: nothing to answer.
      if (method === "notifications/initialized") this.#emit(this.onReady, "onReady", { client: this.#client });
      return;
    }
    const answer = (result: unknown) => this.#write({ jsonrpc: "2.0", id, result });
    switch (method) {
      case "initialize": {
        const info = params.clientInfo as { name?: string } | undefined;
        this.#client = info?.name ?? "";
        return answer({
          protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : PROTOCOL,
          capabilities: { tools: { listChanged: true } },
          serverInfo: { name: this.name, version: this.version },
          ...(this.instructions ? { instructions: this.instructions } : {}),
        });
      }
      case "ping":
        return answer({});
      case "tools/list":
        return answer({ tools: this.tools });
      case "tools/call": {
        const name = String(params.name ?? "");
        if (!this.tools.some((t) => t.name === name)) return this.#write({ jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${name}` } });
        if (!this.onCall) return answer({ content: [{ type: "text", text: "This server has no handler for tool calls." }], isError: true });
        const key = `c${this.#next++}`;
        this.#pending.set(key, id);
        return this.#emit(this.onCall, "onCall", { id: key, name, arguments: (params.arguments ?? {}) as Record<string, unknown> });
      }
      default:
        return this.#write({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${String(method)}` } });
    }
  }

  #write(message: Record<string, unknown>): void {
    (this.output ?? process.stdout).write(`${JSON.stringify(message)}\n`);
  }

  #emit(handler: Handler | null, event: string, payload: Record<string, unknown>): void {
    fire((to, action, p) => this.send(to, action, p), handler, event, { sender: this.thingId, ...payload });
  }
}

export default McpServer;
