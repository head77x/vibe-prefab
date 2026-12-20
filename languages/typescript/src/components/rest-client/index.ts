// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/** How requests prove who they are (TRESTClient.Authenticator). */
export type RestAuth =
  | { kind: "none" }
  | { kind: "basic"; username: string; password: string }
  | { kind: "bearer"; token: string }
  | { kind: "apiKey"; name: string; value: string; in?: "header" | "query" };

/** Base64 of UTF-8 text (for basic authentication). */
export function base64(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

/** Follow a dotted path such as "data.items" into parsed JSON ("" is the value itself). */
export function pick(value: unknown, path: string): unknown {
  return path.split(".").filter(Boolean).reduce<unknown>((v, key) => (v && typeof v === "object" ? (v as Record<string, unknown>)[key] : undefined), value);
}

type Pending = { reply?: Reply; method: string; url: string };

/**
 * A REST API client (Delphi's TRESTClient + TRESTRequest + TRESTResponse, its authenticators, and
 * TRESTResponseDataSetAdapter). execute sends method + resource ("customers/{id}", filled from params)
 * relative to baseURL through any http component, and answers the parsed JSON. With a dataset, a JSON array
 * (found at rootElement) replaces the dataset's records.
 *
 * @tags network, rest, http
 */
export class RestClient extends Component {
  baseURL = "";
  /** The http component that carries requests (http-fetch for the network, http-memory offline). */
  http: Address = { component: "http" };
  /** Headers on every request. */
  headers: Record<string, string> = {};
  auth: RestAuth = { kind: "none" };
  /** Milliseconds before giving up; 0 means never. */
  timeout = 30000;
  /** Dataset to fill with JSON array answers (TRESTResponseDataSetAdapter), or null. */
  dataset: Address | null = null;
  /** Where the array is inside the answer, such as "data.items"; "" means the answer itself. */
  rootElement = "";
  /** Sent after every answer: { sender, method, url, status, ok, data }. */
  onAfterExecute: Handler | null = null;
  /** Sent when there is no answer or the status is not 2xx: { sender, method, url, status, error }. */
  onError: Handler | null = null;

  /**
   * Send a request (TRESTRequest.Execute). body objects are sent as JSON.
   * @replies status: number - HTTP status.
   * @replies ok: boolean - Status 200-299.
   * @replies data: unknown - The answer, parsed as JSON when it is JSON, otherwise text.
   * @replies headers: Record<string, string> - Response headers.
   */
  execute({ method = "GET", resource = "", params = {}, query = {}, body, headers = {}, reply }: { method?: string; resource?: string; params?: Record<string, unknown>; query?: Record<string, unknown>; body?: unknown; headers?: Record<string, string>; reply?: Reply }): void {
    const path = resource.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(String(params[name] ?? "")));
    let url: URL;
    try {
      url = new URL(path, this.baseURL.endsWith("/") || !this.baseURL ? this.baseURL || undefined : `${this.baseURL}/`);
    } catch {
      return this.#fail({ method, url: `${this.baseURL}${path}` }, `invalid URL: ${this.baseURL} + ${path}`, reply);
    }
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const all: Record<string, string> = { accept: "application/json", ...this.headers, ...headers };
    const a = this.auth;
    if (a.kind === "basic") all.authorization = `Basic ${base64(`${a.username}:${a.password}`)}`;
    else if (a.kind === "bearer") all.authorization = `Bearer ${a.token}`;
    else if (a.kind === "apiKey") {
      if (a.in === "query") url.searchParams.set(a.name, a.value);
      else all[a.name] = a.value;
    }
    const payload: Record<string, unknown> = { method: method.toUpperCase(), url: url.href, headers: all, timeout: this.timeout };
    if (body !== undefined) {
      payload.body = typeof body === "string" ? body : JSON.stringify(body);
      if (typeof body !== "string" && !Object.keys(all).some((k) => k.toLowerCase() === "content-type")) all["content-type"] = "application/json";
    }
    const pending: Pending = { method: method.toUpperCase(), url: url.href, ...(reply ? { reply } : {}) };
    this.send(this.http, "request", { ...payload, reply: this.replyTo("onResponse", pending) });
  }

  setBaseURL({ baseURL, http }: { baseURL: string; http?: Address }): void {
    this.baseURL = baseURL;
    if (http) this.http = http;
  }

  setAuth({ auth }: { auth: RestAuth }): void {
    this.auth = auth;
  }

  /** From the http component. */
  onResponse({ status, ok, headers = {}, body = "", error, context }: { status?: number; ok?: boolean; headers?: Record<string, string>; body?: string; error?: string; context: Pending }): void {
    if (error !== undefined || status === undefined) return this.#fail(context, error ?? "no response", context.reply);
    let data: unknown = body;
    if (/json/i.test(headers["content-type"] ?? "") || /^\s*[[{]/.test(body)) {
      try {
        data = body ? JSON.parse(body) : null;
      } catch {
        data = body;
      }
    }
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    fire(send, this.onAfterExecute, "onAfterExecute", { sender: this.thingId, method: context.method, url: context.url, status, ok: !!ok, data });
    if (!ok) fire(send, this.onError, "onError", { sender: this.thingId, method: context.method, url: context.url, status, error: `HTTP ${status}` });
    if (ok && this.dataset) {
      const rows = pick(data, this.rootElement);
      if (Array.isArray(rows)) this.send(this.dataset, "loadRecords", { records: rows.filter((r) => r && typeof r === "object") });
    }
    this.reply(context.reply, { status, ok: !!ok, data, headers });
  }

  #fail(context: { method: string; url: string }, error: string, reply?: Reply): void {
    fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, method: context.method, url: context.url, status: 0, error });
    this.reply(reply, { error });
  }
}

export default RestClient;
