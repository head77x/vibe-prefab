// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { type HttpRoute, type IncomingRequest, lowerHeaders, matchRoute, routeResponse, type ServerAnswer } from "../../interfaces/http.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/** An API Gateway HTTP API v2 or Lambda Function URL event. */
export type LambdaHttpEvent = {
  version?: string;
  rawPath?: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  cookies?: string[];
  body?: string;
  isBase64Encoded?: boolean;
  requestContext?: { stage?: string; http?: { method?: string; path?: string } };
  httpMethod?: string;
  path?: string;
};

/** The response API Gateway and Function URLs expect. */
export type LambdaHttpResponse = { statusCode: number; headers: Record<string, string>; body: string; isBase64Encoded: boolean };

/**
 * Turns AWS Lambda HTTP API v2 and Function URL events into the same route and onRequest flow as
 * http-server, and answers the Lambda response. Tests call handle in process; no AWS credentials are needed.
 * When API Gateway sends a named stage (requestContext.stage other than "$default"), a leading /<stage>
 * on the path is stripped so routes such as /api/health still match.
 *
 * @platform node
 * @tags http, server, lambda, aws, node
 */
export class HttpLambda extends Component {
  routes: HttpRoute[] = [];
  /** Allow requests from any origin (Access-Control-Allow-*), and answer preflight requests. */
  cors = true;
  /** Milliseconds before an unanswered request gets 504. */
  timeout = 30000;
  /** Requests no route answers: { sender, id, method, path, query, params, headers, body }. Answer with respond. */
  onRequest: Handler | null = null;

  #pending = new Map<string, { reply?: Reply; timer: ReturnType<typeof setTimeout> }>();
  #next = 1;

  destroy(): void {
    for (const [id, pending] of this.#pending) {
      clearTimeout(pending.timer);
      this.#finish(id, { status: 504, headers: { "content-type": "text/plain; charset=utf-8" }, body: "timeout" });
    }
  }

  /**
   * Handle one Lambda HTTP event. The reply receives the Lambda response.
   * @replies statusCode: number - HTTP status.
   * @replies headers: Record<string,string> - Response headers.
   * @replies body: string - Response body, base64 when isBase64Encoded is true.
   * @replies isBase64Encoded: boolean - True when body is base64 bytes.
   */
  handle({ event, reply }: { event: LambdaHttpEvent; reply?: Reply }): void {
    const incoming = readEvent(event, `h${this.#next++}`);
    if (this.cors && incoming.method === "OPTIONS") return this.reply(reply, this.#lambda({ status: 204, headers: {}, body: "" }));
    const found = matchRoute(this.routes, incoming.method, incoming.path);
    if (found) return this.reply(reply, this.#lambda(routeResponse(found.route, { ...incoming, params: found.params })));
    if (!this.onRequest) return this.reply(reply, this.#lambda({ status: 404, headers: { "content-type": "text/plain; charset=utf-8" }, body: "not found" }));
    const timer = setTimeout(() => this.respond({ id: incoming.id, status: 504, body: "timeout" }), this.timeout);
    this.#pending.set(incoming.id, { reply, timer });
    fire((to, action, payload) => this.send(to, action, payload), this.onRequest, "onRequest", { sender: this.thingId, ...incoming, params: foundParams(this.routes, incoming) });
  }

  /** Answer a request handed to onRequest. Objects as body become JSON. */
  respond({ id, status = 200, headers = {}, body = "" }: { id: string; status?: number; headers?: Record<string, string>; body?: unknown }): void {
    if (!this.#pending.has(id)) return;
    this.#finish(id, routeResponse({ path: "", status, headers, body }, { id, method: "", path: "", query: {}, params: {}, headers: {}, body: "" }));
  }

  setRoute({ route }: { route: HttpRoute }): void {
    this.routes = [...this.routes.filter((route0) => !(route0.path === route.path && (route0.method ?? "") === (route.method ?? ""))), route];
  }

  #finish(id: string, answer: ServerAnswer): void {
    const pending = this.#pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.#pending.delete(id);
    this.reply(pending.reply, this.#lambda(answer));
  }

  #lambda(answer: ServerAnswer): LambdaHttpResponse {
    const cors: Record<string, string> = this.cors ? { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "*", "access-control-expose-headers": "*" } : {};
    const bytes = answer.body instanceof Uint8Array;
    return {
      statusCode: answer.status,
      headers: { ...cors, ...answer.headers },
      body: bytes ? Buffer.from(answer.body as Uint8Array).toString("base64") : String(answer.body),
      isBase64Encoded: bytes,
    };
  }
}

function foundParams(routes: HttpRoute[], incoming: IncomingRequest): Record<string, string> {
  return matchRoute(routes, incoming.method, incoming.path)?.params ?? {};
}

function readEvent(event: LambdaHttpEvent, id: string): IncomingRequest {
  const method = (event.requestContext?.http?.method ?? event.httpMethod ?? "GET").toUpperCase();
  const path = stripStage(decodeURIComponent(event.rawPath ?? event.requestContext?.http?.path ?? event.path ?? "/"), event.requestContext?.stage);
  const query = event.queryStringParameters
    ? Object.fromEntries(Object.entries(event.queryStringParameters).filter((entry): entry is [string, string] => entry[1] !== undefined))
    : Object.fromEntries(new URLSearchParams(event.rawQueryString ?? ""));
  const headers = lowerHeaders(Object.fromEntries(Object.entries(event.headers ?? {}).map(([name, value]) => [name, value ?? ""])));
  if (event.cookies?.length) headers.cookie = event.cookies.join("; ");
  const raw = event.body ?? "";
  const body = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  return { id, method, path, query, params: {}, headers, body };
}

/** Drop a named API Gateway stage prefix (/prod/api → /api). $default and missing stage leave the path as it is. */
function stripStage(path: string, stage?: string): string {
  if (!stage || stage === "$default") return path;
  const prefix = `/${stage}`;
  if (path === prefix) return "/";
  if (path.startsWith(`${prefix}/`)) return path.slice(prefix.length) || "/";
  return path;
}

export default HttpLambda;
