// SPDX-License-Identifier: Apache-2.0
import { connect, type Socket } from "node:net";
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/** Split a text stream into lines: returns the complete lines and keeps the rest for next time. */
export function takeLines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split(/\r?\n/);
  const rest = parts.pop() ?? "";
  return { lines: parts, rest };
}

/**
 * A TCP client in Node.js (Delphi's TIdTCPClient). In "line" mode every received line is one onData and
 * sendText ends lines for you (IOHandler.WriteLn / ReadLn); in "raw" mode data arrives as it comes.
 *
 * @platform node
 * @tags network, tcp, node
 */
export class TcpClient extends Component {
  host = "127.0.0.1";
  port = 0;
  mode: "line" | "raw" = "line";
  /** Connect at start. */
  active = false;
  /** Sent once connected: { sender, host, port }. */
  onConnected: Handler | null = null;
  /** Sent for every line (or chunk): { sender, text }. */
  onData: Handler | null = null;
  /** Sent when the connection ends: { sender }. */
  onDisconnected: Handler | null = null;
  onError: Handler | null = null;

  #socket: Socket | null = null;
  #buffer = "";

  start(): void {
    if (this.active) this.connect({});
  }

  destroy(): void {
    this.#socket?.destroy();
    this.#socket = null;
  }

  /**
   * Connect, to host and port or new ones (Connect).
   * @replies connected: boolean - Connected.
   */
  connect({ host, port, reply }: { host?: string; port?: number; reply?: Reply }): void {
    if (host) this.host = host;
    if (port) this.port = port;
    this.#socket?.destroy();
    this.#buffer = "";
    const socket = connect({ host: this.host, port: this.port });
    this.#socket = socket;
    socket.setEncoding("utf8");
    const emit = (h: Handler | null, event: string, p: Record<string, unknown> = {}) => fire((to, a, q) => this.send(to, a, q), h, event, { sender: this.thingId, ...p });
    let connected = false;
    this.defer(
      new Promise<void>((resolve) => {
        socket.once("connect", () => {
          connected = true;
          emit(this.onConnected, "onConnected", { host: this.host, port: this.port });
          this.reply(reply, { connected: true });
          resolve();
        });
        socket.once("error", (error) => {
          if (this.#socket === socket) this.#socket = null;
          emit(this.onError, "onError", { error: error.message });
          this.reply(reply, { error: error.message });
          resolve();
        });
      }),
    );
    socket.on("data", (chunk: string) => {
      if (this.mode === "raw") return emit(this.onData, "onData", { text: chunk });
      const { lines, rest } = takeLines(this.#buffer + chunk);
      this.#buffer = rest;
      for (const text of lines) emit(this.onData, "onData", { text });
    });
    socket.on("close", () => {
      if (this.#socket === socket) this.#socket = null;
      if (connected) emit(this.onDisconnected, "onDisconnected");
    });
  }

  /** Send text; in line mode a line end is added (WriteLn). */
  sendText({ text }: { text: string }): void {
    if (!this.#socket) return fire((to, a, q) => this.send(to, a, q), this.onError, "onError", { sender: this.thingId, error: "not connected" });
    this.#socket.write(this.mode === "line" && !text.endsWith("\n") ? `${text}\r\n` : text);
  }

  disconnect(): void {
    this.#socket?.end();
  }
}

export default TcpClient;
