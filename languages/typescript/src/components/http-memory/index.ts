// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { answerBody, type HttpRequest, type HttpRoute, type IncomingRequest, lowerHeaders, matchRoute, routeResponse, type ServerAnswer, STATUS_TEXT } from "../../interfaces/http.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/**
 * An HTTP server and client in one, inside the Program (implements http). Requests never leave the page:
 * routes answer them, and anything no route answers goes to onRequest, whose handler calls respond. Use it
 * for tests, demos, and offline pages; swap it for http-fetch to talk to the real network.
 *
 * @implements http
 * @tags network, http, test
 */
export class HttpMemory extends Component {
  routes: HttpRoute[] = [];
  /** Requests no route answers: { sender, id, method, path, query, params, headers, body }. Answer with respond. */
  onRequest: Handler | null = null;
  /** Milliseconds before an unanswered onRequest request fails with 504. */
  timeout = 30000;

  #pending = new Map<string, { reply?: Reply; url: string; timer: ReturnType<typeof setTimeout>; responseType: "text" | "bytes" }>();
  #log: { method: string; url: string; body: string }[] = [];
  #next = 1;

  destroy(): void {
    for (const p of this.#pending.values()) clearTimeout(p.timer);
  }

  request({ method = "GET", url, headers = {}, body = "", responseType = "text", reply }: HttpRequest): void {
    let parsed: URL;
    try {
      parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) throw new Error();
    } catch {
      return this.reply(reply, { error: `invalid URL: ${url}` });
    }
    const verb = method.toUpperCase();
    this.#log.push({ method: verb, url, body });
    const id = `m${this.#next++}`;
    const found = matchRoute(this.routes, verb, decodeURIComponent(parsed.pathname));
    const incoming: IncomingRequest = { id, method: verb, path: decodeURIComponent(parsed.pathname), query: Object.fromEntries(parsed.searchParams), params: found?.params ?? {}, headers: lowerHeaders(headers), body };
    if (found) return this.#answer(reply, url, routeResponse(found.route, incoming), responseType);
    if (!this.onRequest) return this.#answer(reply, url, { status: 404, headers: { "content-type": "text/plain; charset=utf-8" }, body: "not found" }, responseType);
    const timer = setTimeout(() => this.respond({ id, status: 504, body: "timeout" }), this.timeout);
    this.#pending.set(id, { ...(reply ? { reply } : {}), url, timer, responseType });
    fire((to, a, p) => this.send(to, a, p), this.onRequest, "onRequest", { sender: this.thingId, ...incoming });
  }

  /** Answer a request handed to onRequest. Objects as body become JSON. */
  respond({ id, status = 200, headers = {}, body = "" }: { id: string; status?: number; headers?: Record<string, string>; body?: unknown }): void {
    const pending = this.#pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.#pending.delete(id);
    const r = routeResponse({ path: "", status, headers, body }, { id, method: "", path: "", query: {}, params: {}, headers: {}, body: "" });
    this.#answer(pending.reply, pending.url, r, pending.responseType);
  }

  /** Add (or replace, by method and path) a route. */
  setRoute({ route }: { route: HttpRoute }): void {
    this.routes = [...this.routes.filter((r) => !(r.path === route.path && (r.method ?? "") === (route.method ?? ""))), route];
  }

  /**
   * Answer every request made so far (newest last), for tests.
   * @replies requests: { method: string; url: string; body: string }[] - The requests.
   */
  getRequests({ reply }: { reply?: Reply }): void {
    this.reply(reply, { requests: this.#log.map((r) => ({ ...r })) });
  }

  #answer(reply: Reply | undefined, url: string, r: ServerAnswer, responseType: "text" | "bytes"): void {
    this.reply(reply, { status: r.status, statusText: STATUS_TEXT[r.status] ?? "", ok: r.status >= 200 && r.status < 300, headers: lowerHeaders(r.headers), ...answerBody(r.body, responseType), url });
  }
}

export default HttpMemory;
