// SPDX-License-Identifier: Apache-2.0
import { createSocket, type Socket } from "node:dgram";
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/**
 * UDP datagrams in Node.js (Delphi's TIdUDPClient and TIdUDPServer in one: every socket can both send and
 * receive). It binds to port (0 picks a free one) and reports each datagram with who sent it.
 *
 * @platform node
 * @tags network, udp, node
 */
export class Udp extends Component {
  /** Port to receive on; 0 picks a free one (see onListening). */
  port = 0;
  host = "127.0.0.1";
  /** Bind at start. */
  active = true;
  /** Sent once bound: { sender, port }. */
  onListening: Handler | null = null;
  /** Sent for each datagram: { sender, text, host, port }. */
  onData: Handler | null = null;
  onError: Handler | null = null;

  #socket: Socket | null = null;

  start(): void {
    if (this.active) this.open({});
  }

  destroy(): void {
    this.close();
  }

  /**
   * Bind and start receiving.
   * @replies port: number - The bound port.
   */
  open({ reply }: { reply?: Reply }): void {
    if (this.#socket) return;
    const socket = createSocket("udp4");
    this.#socket = socket;
    const emit = (h: Handler | null, event: string, p: Record<string, unknown>) => fire((to, a, q) => this.send(to, a, q), h, event, { sender: this.thingId, ...p });
    socket.on("message", (msg, rinfo) => emit(this.onData, "onData", { text: msg.toString("utf8"), host: rinfo.address, port: rinfo.port }));
    socket.on("error", (error) => emit(this.onError, "onError", { error: error.message }));
    this.defer(
      new Promise<void>((resolve) => {
        socket.bind(this.port, this.host, () => {
          const port = socket.address().port;
          emit(this.onListening, "onListening", { port });
          this.reply(reply, { port });
          resolve();
        });
      }),
    );
  }

  /** Send one datagram (Send / SendBuffer). */
  sendText({ host = "127.0.0.1", port, text }: { host?: string; port: number; text: string }): void {
    const socket = this.#socket;
    if (!socket) return fire((to, a, q) => this.send(to, a, q), this.onError, "onError", { sender: this.thingId, error: "not open" });
    this.defer(new Promise<void>((resolve) => socket.send(text, port, host, () => resolve())));
  }

  close(): void {
    this.#socket?.close();
    this.#socket = null;
  }
}

export default Udp;
