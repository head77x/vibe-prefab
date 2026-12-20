// SPDX-License-Identifier: Apache-2.0
import { createServer, type Server, type Socket } from "node:net";
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { takeLines } from "../tcp-client/index.js";

/**
 * A TCP server in Node.js (Delphi's TIdTCPServer). Each connection gets an id; onData carries it, and
 * sendText answers that connection. "line" mode works in lines, "raw" in chunks.
 *
 * @platform node
 * @tags network, tcp, server, node
 */
export class TcpServer extends Component {
  /** Port to listen on; 0 picks a free one (see onListening). */
  port = 0;
  host = "127.0.0.1";
  mode: "line" | "raw" = "line";
  /** Listen at start. */
  active = true;
  /** Sent once listening: { sender, port }. */
  onListening: Handler | null = null;
  /** Sent for each new connection: { sender, connection, remote }. */
  onConnect: Handler | null = null;
  /** Sent for each line (or chunk): { sender, connection, text }. */
  onData: Handler | null = null;
  onDisconnect: Handler | null = null;
  onError: Handler | null = null;

  #server: Server | null = null;
  #sockets = new Map<string, Socket>();
  #next = 1;

  start(): void {
    if (this.active) this.open({});
  }

  destroy(): void {
    this.close({});
  }

  /**
   * Start listening.
   * @replies port: number - The port.
   */
  open({ reply }: { reply?: Reply }): void {
    if (this.#server) return;
    const emit = (h: Handler | null, event: string, p: Record<string, unknown>) => fire((to, a, q) => this.send(to, a, q), h, event, { sender: this.thingId, ...p });
    const server = createServer((socket) => {
      const connection = `c${this.#next++}`;
      this.#sockets.set(connection, socket);
      socket.setEncoding("utf8");
      let buffer = "";
      emit(this.onConnect, "onConnect", { connection, remote: `${socket.remoteAddress}:${socket.remotePort}` });
      socket.on("data", (chunk: string) => {
        if (this.mode === "raw") return emit(this.onData, "onData", { connection, text: chunk });
        const { lines, rest } = takeLines(buffer + chunk);
        buffer = rest;
        for (const text of lines) emit(this.onData, "onData", { connection, text });
      });
      socket.on("error", () => undefined);
      socket.on("close", () => {
        this.#sockets.delete(connection);
        emit(this.onDisconnect, "onDisconnect", { connection });
      });
    });
    this.#server = server;
    this.defer(
      new Promise<void>((resolve) => {
        server.once("error", (error) => {
          this.#server = null;
          emit(this.onError, "onError", { error: error.message });
          this.reply(reply, { error: error.message });
          resolve();
        });
        server.listen(this.port, this.host, () => {
          const address = server.address();
          const port = typeof address === "object" && address ? address.port : this.port;
          emit(this.onListening, "onListening", { port });
          this.reply(reply, { port });
          resolve();
        });
      }),
    );
  }

  close({ reply }: { reply?: Reply }): void {
    const server = this.#server;
    this.#server = null;
    for (const s of this.#sockets.values()) s.destroy();
    this.#sockets.clear();
    if (!server) return this.reply(reply, { closed: false });
    this.defer(new Promise<void>((resolve) => server.close(() => (this.reply(reply, { closed: true }), resolve()))));
  }

  /** Send to one connection; in line mode a line end is added. */
  sendText({ connection, text }: { connection: string; text: string }): void {
    this.#sockets.get(connection)?.write(this.#framed(text));
  }

  /** Send to every connection. */
  sendAll({ text }: { text: string }): void {
    for (const s of this.#sockets.values()) s.write(this.#framed(text));
  }

  /** Close one connection. */
  disconnect({ connection }: { connection: string }): void {
    this.#sockets.get(connection)?.end();
  }

  #framed(text: string): string {
    return this.mode === "line" && !text.endsWith("\n") ? `${text}\r\n` : text;
  }
}

export default TcpServer;
