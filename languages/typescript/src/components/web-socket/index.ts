// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

type Socket = { readyState: number; send(data: string): void; close(code?: number, reason?: string): void; onopen: ((e: unknown) => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onclose: ((e: { code: number; reason: string; wasClean: boolean }) => void) | null; onerror: ((e: unknown) => void) | null };
type SocketClass = new (url: string, protocols?: string[]) => Socket;

const STATES = ["connecting", "open", "closing", "closed"];

/**
 * A WebSocket client, in browsers and in Node.js 22+ (the role of sgcWebSockets / TsgcWebSocketClient for
 * Delphi). Text messages in both directions; with autoReconnect it connects again after a lost connection.
 *
 * @tags network, websocket
 */
export class WebSocketClient extends Component {
  /** ws:// or wss:// address. */
  url = "";
  /** Connect at start. */
  active = false;
  protocols: string[] = [];
  /** Connect again after the connection is lost (not after close). */
  autoReconnect = false;
  /** Milliseconds before connecting again. */
  reconnectDelay = 2000;
  /** Sent once connected: { sender, url }. */
  onOpen: Handler | null = null;
  /** Sent for every message: { sender, data }. */
  onMessage: Handler | null = null;
  /** Sent when the connection ends: { sender, code, reason, wasClean }. */
  onClose: Handler | null = null;
  /** Sent when connecting or sending fails: { sender, error }. */
  onError: Handler | null = null;

  #socket: Socket | null = null;
  #closing = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  start(): void {
    if (this.active && this.url) this.open({});
  }

  destroy(): void {
    clearTimeout(this.#timer);
    this.#closing = true;
    this.#socket?.close();
    this.#socket = null;
  }

  /** Connect, to url or a new address (Active := True). */
  open({ url }: { url?: string }): void {
    if (url) this.url = url;
    clearTimeout(this.#timer);
    this.#closing = false;
    this.#socket?.close();
    const Ws = (globalThis as { WebSocket?: SocketClass }).WebSocket;
    if (!Ws) return this.#error("this platform has no WebSocket");
    let socket: Socket;
    try {
      socket = new Ws(this.url, this.protocols.length > 0 ? this.protocols : undefined);
    } catch (error) {
      return this.#error((error as Error).message || String(error));
    }
    this.#socket = socket;
    const send = (h: Handler | null, event: string, p: Record<string, unknown>) => fire((to, a, q) => this.send(to, a, q), h, event, { sender: this.thingId, ...p });
    socket.onopen = () => send(this.onOpen, "onOpen", { url: this.url });
    socket.onmessage = (e) => send(this.onMessage, "onMessage", { data: typeof e.data === "string" ? e.data : String(e.data) });
    socket.onerror = () => this.#error(`cannot talk to ${this.url}`);
    socket.onclose = (e) => {
      if (this.#socket !== socket) return;
      this.#socket = null;
      send(this.onClose, "onClose", { code: e.code, reason: e.reason, wasClean: e.wasClean });
      if (this.autoReconnect && !this.#closing) this.#timer = setTimeout(() => this.open({}), this.reconnectDelay);
    };
  }

  /** Close the connection (Active := False). */
  close({ code = 1000, reason = "" }: { code?: number; reason?: string }): void {
    clearTimeout(this.#timer);
    this.#closing = true;
    this.#socket?.close(code, reason);
  }

  /** Send a text message (WriteData). */
  sendText({ text }: { text: string }): void {
    if (this.#socket?.readyState !== 1) return this.#error("not connected");
    this.#socket.send(text);
  }

  /**
   * Answer the connection state.
   * @replies state: string - connecting, open, closing, or closed.
   * @replies url: string - The address.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { state: STATES[this.#socket?.readyState ?? 3], url: this.url });
  }

  #error(error: string): void {
    fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, error });
  }
}

export default WebSocketClient;
