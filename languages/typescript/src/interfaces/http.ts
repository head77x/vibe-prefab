// SPDX-License-Identifier: Apache-2.0
import type { Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * http: send one HTTP request and answer the response (Delphi's TNetHTTPClient / THTTPClient / TIdHTTP).
 * Implementations: http-fetch (real network, browser and Node) and http-memory (an in-process server for
 * tests, demos, and offline pages). Failures that produce no response (bad URL, no connection, timeout)
 * answer { error }. Any HTTP status, 404 or 500 included, is a response.
 *
 * Servers (http-memory, http-server) answer with routes: fixed responses or echoes, and everything else
 * goes to an onRequest handler that calls back respond.
 *
 * With responseType "bytes" the answer carries the body as bytes (a Uint8Array) instead of text, for binary
 * files; a "range: bytes=start-end" request header asks for part of one (206 Partial Content).
 */

export type HttpRequest = { method?: string; url: string; headers?: Record<string, string>; body?: string; timeout?: number; responseType?: "text" | "bytes"; reply?: Reply };
export type HttpResponse = { status: number; statusText: string; ok: boolean; headers: Record<string, string>; body: string; bytes?: Uint8Array; url: string };

/** What a server sends back: its status, headers, and body as text or bytes. */
export type ServerAnswer = { status: number; headers: Record<string, string>; body: string | Uint8Array };

/**
 * A fixed server answer. path matches exactly, with ":name" segments, or as a prefix when it ends with "*".
 * A Uint8Array body is sent as binary (application/octet-stream unless headers say otherwise), and requests
 * with a "range: bytes=…" header get that part of it.
 */
export type HttpRoute = { method?: string; path: string; status?: number; headers?: Record<string, string>; body?: unknown; echo?: boolean };

/** What a server hands its onRequest handler (and what an echo route answers). */
export type IncomingRequest = { id: string; method: string; path: string; query: Record<string, string>; params: Record<string, string>; headers: Record<string, string>; body: string };

export const STATUS_TEXT: Record<number, string> = { 200: "OK", 201: "Created", 204: "No Content", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 500: "Internal Server Error", 502: "Bad Gateway", 504: "Gateway Timeout" };

/** Find the route for a request; params holds the ":name" segments. */
export function matchRoute(routes: HttpRoute[], method: string, path: string): { route: HttpRoute; params: Record<string, string> } | null {
  const parts = path.split("/").filter(Boolean);
  for (const route of routes) {
    if (route.method && route.method.toUpperCase() !== method.toUpperCase()) continue;
    if (route.path.endsWith("*")) {
      if (path.startsWith(route.path.slice(0, -1))) return { route, params: {} };
      continue;
    }
    const want = route.path.split("/").filter(Boolean);
    if (want.length !== parts.length) continue;
    const params: Record<string, string> = {};
    if (want.every((w, i) => (w.startsWith(":") ? ((params[w.slice(1)] = decodeURIComponent(parts[i] as string)), true) : w === parts[i]))) return { route, params };
  }
  return null;
}

/** The answer a route gives: its fixed status, headers, and body (objects become JSON, bytes stay bytes), or an echo of the request. */
export function routeResponse(route: HttpRoute, request: IncomingRequest): ServerAnswer {
  if (route.body instanceof Uint8Array) return bytesResponse(route.body, route.status ?? 200, route.headers, request.headers.range);
  if (route.echo) {
    const { id: _, ...echo } = request;
    return { status: route.status ?? 200, headers: { "content-type": "application/json", ...route.headers }, body: JSON.stringify(echo) };
  }
  const json = typeof route.body !== "string" && route.body !== undefined;
  return { status: route.status ?? 200, headers: { ...(json ? { "content-type": "application/json" } : { "content-type": "text/plain; charset=utf-8" }), ...route.headers }, body: json ? JSON.stringify(route.body) : String(route.body ?? "") };
}

/**
 * Binary content, honouring one "bytes=start-end" range (start-, -suffix, and start-end forms): 206 with
 * content-range for a range it can serve, 416 for one it cannot, the whole body otherwise.
 */
export function bytesResponse(bytes: Uint8Array, status: number, headers: Record<string, string> = {}, range?: string): ServerAnswer {
  const base = { "content-type": "application/octet-stream", "accept-ranges": "bytes", ...headers };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!m || (m[1] === "" && m[2] === "")) return { status, headers: { ...base, "content-length": String(bytes.length) }, body: bytes };
  const size = bytes.length;
  let start: number;
  let end: number;
  if (m[1] === "") {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return { status: 416, headers: { ...base, "content-range": `bytes */${size}` }, body: "" };
  return { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) }, body: bytes.slice(start, end + 1) };
}

/** The reply fields for a server answer, as text or, with responseType "bytes", as bytes. */
export function answerBody(body: string | Uint8Array, responseType: "text" | "bytes" = "text"): { body: string; bytes?: Uint8Array } {
  if (responseType === "bytes") return { body: "", bytes: typeof body === "string" ? new TextEncoder().encode(body) : body };
  return { body: typeof body === "string" ? body : new TextDecoder().decode(body) };
}

/** Lower-case header names. */
export function lowerHeaders(headers: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
}

const reply = { type: "Reply", description: "Where to send the answer." };

export const httpInterface: InterfaceDefinition = {
  name: "http",
  description: "Sends one HTTP request and answers the response. Statuses such as 404 are responses; only failures without a response (bad URL, no connection, timeout) answer { error }.",
  actions: {
    request: {
      description: "Send a request.",
      payload: {
        method: { type: "string", description: "GET, POST, PUT, PATCH, DELETE… (default GET)." },
        url: { type: "string", description: "Absolute http(s) URL.", required: true },
        headers: { type: "Record<string,string>", description: "Request headers." },
        body: { type: "string", description: "Request body." },
        timeout: { type: "number", description: "Milliseconds before giving up (0: never)." },
        responseType: { type: '"text" | "bytes"', description: 'How to answer the body: text (default), or bytes for binary files.' },
        reply: { ...reply, required: true },
      },
      replies: {
        status: { type: "number", description: "HTTP status." },
        statusText: { type: "string", description: "Status text." },
        ok: { type: "boolean", description: "Status 200-299." },
        headers: { type: "Record<string,string>", description: "Response headers, lower-case names." },
        body: { type: "string", description: "Response body as text (empty with responseType bytes)." },
        bytes: { type: "Uint8Array", description: "Response body as bytes, with responseType bytes." },
        url: { type: "string", description: "Final URL." },
        error: { type: "string", description: "Set instead when there was no response." },
      },
    },
  },
};
