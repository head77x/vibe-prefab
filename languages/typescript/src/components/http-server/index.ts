// SPDX-License-Identifier: Apache-2.0
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Component, type Reply } from "../../framework/component.js";
import { type HttpRoute, type IncomingRequest, lowerHeaders, matchRoute, routeResponse, type ServerAnswer } from "../../interfaces/http.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/**
 * An HTTP server in Node.js (Delphi's TIdHTTPServer and WebBroker). Routes answer fixed responses or
 * echoes; anything else goes to onRequest, whose handler answers with respond. With cors on, pages from
 * anywhere (file:// included) may call it.
 *
 * @platform node
 * @tags network, http, server, node
 */
export class HttpServer extends Component {
  /** Port to listen on; 0 picks a free one (see onListening). */
  port = 0;
  host = "127.0.0.1";
  /** Listen at start. */
  active = true;
  routes: HttpRoute[] = [];
  /** Allow requests from any origin (Access-Control-Allow-*), and answer preflight requests. */
  cors = true;
  /** Milliseconds before an unanswered request gets 504. */
  timeout = 30000;
  /** Requests no route answers: { sender, id, method, path, query, params, headers, body }. Answer with respond. */
  onRequest: Handler | null = null;
  /** Sent once listening: { sender, port, url }. */
  onListening: Handler | null = null;
  onError: Handler | null = null;

  #server: Server | null = null;
  #pending = new Map<string, { res: ServerResponse; timer: ReturnType<typeof setTimeout> }>();
  #next = 1;

  start(): void {
    if (this.active) this.open({});
  }

  destroy(): void {
    this.close({});
  }

  /**
   * Start listening (Active := True).
   * @replies port: number - The port.
   * @replies url: string - The base URL.
   */
  open({ reply }: { reply?: Reply }): void {
    if (this.#server) return;
    const server = createServer((req, res) => this.#handle(req, res));
    this.#server = server;
    this.defer(
      new Promise<void>((resolve) => {
        server.once("error", (error) => {
          this.#server = null;
          this.#error(error.message);
          this.reply(reply, { error: error.message });
          resolve();
        });
        server.listen(this.port, this.host, () => {
          const address = server.address();
          const port = typeof address === "object" && address ? address.port : this.port;
          const url = `http://${this.host}:${port}`;
          fire((to, a, p) => this.send(to, a, p), this.onListening, "onListening", { sender: this.thingId, port, url });
          this.reply(reply, { port, url });
          resolve();
        });
      }),
    );
  }

  /** Stop listening and drop open connections (Active := False). */
  close({ reply }: { reply?: Reply }): void {
    const server = this.#server;
    this.#server = null;
    for (const [id, p] of this.#pending) {
      clearTimeout(p.timer);
      p.res.destroy();
      this.#pending.delete(id);
    }
    if (!server) return this.reply(reply, { closed: false });
    server.closeAllConnections?.();
    this.defer(new Promise<void>((resolve) => server.close(() => (this.reply(reply, { closed: true }), resolve()))));
  }

  /** Answer a request handed to onRequest. Objects as body become JSON. */
  respond({ id, status = 200, headers = {}, body = "" }: { id: string; status?: number; headers?: Record<string, string>; body?: unknown }): void {
    const pending = this.#pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.#pending.delete(id);
    this.#write(pending.res, routeResponse({ path: "", status, headers, body }, { id, method: "", path: "", query: {}, params: {}, headers: {}, body: "" }));
  }

  setRoute({ route }: { route: HttpRoute }): void {
    this.routes = [...this.routes.filter((r) => !(r.path === route.path && (r.method ?? "") === (route.method ?? ""))), route];
  }

  #handle(req: IncomingMessage, res: ServerResponse): void {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const method = (req.method ?? "GET").toUpperCase();
      if (this.cors && method === "OPTIONS") return this.#write(res, { status: 204, headers: {}, body: "" });
      const path = decodeURIComponent(url.pathname);
      const found = matchRoute(this.routes, method, path);
      const id = `h${this.#next++}`;
      const headers = lowerHeaders(Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : (v ?? "")])));
      const incoming: IncomingRequest = { id, method, path, query: Object.fromEntries(url.searchParams), params: found?.params ?? {}, headers, body: Buffer.concat(chunks).toString("utf8") };
      if (found) return this.#write(res, routeResponse(found.route, incoming));
      if (!this.onRequest) return this.#write(res, { status: 404, headers: { "content-type": "text/plain; charset=utf-8" }, body: "not found" });
      const timer = setTimeout(() => this.respond({ id, status: 504, body: "timeout" }), this.timeout);
      this.#pending.set(id, { res, timer });
      fire((to, a, p) => this.send(to, a, p), this.onRequest, "onRequest", { sender: this.thingId, ...incoming });
    });
  }

  #write(res: ServerResponse, r: ServerAnswer): void {
    const cors = this.cors ? { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*", "access-control-expose-headers": "*" } : {};
    res.writeHead(r.status, { ...cors, ...r.headers });
    res.end(r.body);
  }

  #error(error: string): void {
    fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, error });
  }
}

export default HttpServer;
