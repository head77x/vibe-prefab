// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import { answerBody, type HttpRequest } from "../../interfaces/http.js";

/**
 * Real HTTP with the platform's fetch, in browsers and in Node.js (implements http; Delphi's
 * TNetHTTPClient / THTTPClient / TIdHTTP). From a page, the server must allow the page's origin (CORS).
 *
 * @implements http
 * @tags network, http
 */
export class HttpFetch extends Component {
  /** Headers added to every request (a request's own headers win). */
  headers: Record<string, string> = {};
  /** Default milliseconds before giving up; 0 means never. A request's timeout wins. */
  timeout = 30000;

  request({ method = "GET", url, headers = {}, body, timeout = this.timeout, responseType = "text", reply }: HttpRequest): void {
    let parsed: URL;
    try {
      parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) throw new Error();
    } catch {
      return this.reply(reply, { error: `invalid URL: ${url}` });
    }
    const controller = new AbortController();
    const timer = timeout > 0 ? setTimeout(() => controller.abort(), timeout) : undefined;
    const verb = method.toUpperCase();
    const work = fetch(parsed, { method: verb, headers: { ...this.headers, ...headers }, ...(body !== undefined && verb !== "GET" && verb !== "HEAD" ? { body } : {}), signal: controller.signal })
      .then(async (res) => {
        const content = responseType === "bytes" ? new Uint8Array(await res.arrayBuffer()) : await res.text();
        const out: Record<string, string> = {};
        res.headers.forEach((v, k) => (out[k.toLowerCase()] = v));
        this.reply(reply, { status: res.status, statusText: res.statusText, ok: res.ok, headers: out, ...answerBody(content, responseType), url: res.url || url });
      })
      .catch((error: Error) => this.reply(reply, { error: error.name === "AbortError" ? `timeout after ${timeout} ms` : error.message || String(error) }))
      .finally(() => clearTimeout(timer));
    this.defer(work);
  }
}

export default HttpFetch;
