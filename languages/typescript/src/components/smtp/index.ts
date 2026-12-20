// SPDX-License-Identifier: Apache-2.0
import { connect as netConnect, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/** One mail (TIdMessage). Addresses can be "Name <a@b.c>" or "a@b.c". */
export type Mail = { from?: string; to: string | string[]; cc?: string | string[]; bcc?: string | string[]; replyTo?: string; subject?: string; text?: string; html?: string };

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(",") : []).map((s) => s.trim()).filter(Boolean);
/** The bare address of "Name <a@b.c>". */
export const bareAddress = (a: string) => /<([^>]+)>/.exec(a)?.[1]?.trim() ?? a.trim();
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const wrap = (s: string) => s.replace(/.{1,76}/g, "$&\r\n");
/** A header value, encoded when it is not plain ASCII (RFC 2047). */
export const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

/** The mail as MIME text, ready for DATA (without dot-stuffing). */
export function buildMessage(mail: Mail & { from: string }, date = new Date(), id = `${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}`): string {
  const domain = bareAddress(mail.from).split("@")[1] ?? "localhost";
  const head = [
    `From: ${mail.from}`,
    `To: ${list(mail.to).join(", ")}`,
    ...(list(mail.cc).length > 0 ? [`Cc: ${list(mail.cc).join(", ")}`] : []),
    ...(mail.replyTo ? [`Reply-To: ${mail.replyTo}`] : []),
    `Subject: ${encodeHeader(mail.subject ?? "")}`,
    `Date: ${date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${id}@${domain}>`,
    "MIME-Version: 1.0",
  ];
  const part = (type: string, body: string) => [`Content-Type: ${type}; charset=utf-8`, "Content-Transfer-Encoding: base64", "", wrap(b64(body))].join("\r\n");
  if (!mail.html) return [...head, part("text/plain", mail.text ?? "")].join("\r\n");
  const boundary = `=_pc_${id}`;
  return [...head, `Content-Type: multipart/alternative; boundary="${boundary}"`, "", `--${boundary}`, part("text/plain", mail.text ?? ""), `--${boundary}`, part("text/html", mail.html), `--${boundary}--`, ""].join("\r\n");
}

/** Reads SMTP replies ("250-…" lines up to "250 …") from a socket. */
class ReplyReader {
  #buffer = "";
  #lines: string[] = [];
  #waiting: ((r: { code: number; text: string }) => void)[] = [];
  #ready: { code: number; text: string }[] = [];
  #failed: ((e: Error) => void)[] = [];
  #error: Error | null = null;
  constructor(socket: Socket) {
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => this.#feed(chunk));
    socket.on("error", (e) => this.#fail(e));
    socket.on("close", () => this.#fail(new Error("connection closed")));
  }
  next(): Promise<{ code: number; text: string }> {
    const ready = this.#ready.shift();
    if (ready) return Promise.resolve(ready);
    if (this.#error) return Promise.reject(this.#error);
    return new Promise((resolve, reject) => {
      this.#waiting.push(resolve);
      this.#failed.push(reject);
    });
  }
  #feed(chunk: string): void {
    this.#buffer += chunk;
    let at: number;
    while ((at = this.#buffer.indexOf("\n")) >= 0) {
      const line = this.#buffer.slice(0, at).replace(/\r$/, "");
      this.#buffer = this.#buffer.slice(at + 1);
      this.#lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        const reply = { code: Number(line.slice(0, 3)), text: this.#lines.map((l) => l.slice(4)).join("\n") };
        this.#lines = [];
        const resolve = this.#waiting.shift();
        this.#failed.shift();
        if (resolve) resolve(reply);
        else this.#ready.push(reply);
      }
    }
  }
  #fail(e: Error): void {
    if (this.#error) return;
    this.#error = e;
    for (const reject of this.#failed) reject(e);
    this.#waiting = [];
    this.#failed = [];
  }
}

/**
 * Sends mail over SMTP in Node.js (Delphi's TIdSMTP with TIdMessage and TIdSSLIOHandlerSocketOpenSSL).
 * secure: "none" (plain), "starttls" (upgrade after EHLO, port 587), or "ssl" (TLS from the start, port
 * 465). With a username it logs in with AUTH PLAIN, or AUTH LOGIN when that is all the server offers.
 * Text and HTML bodies are sent as UTF-8.
 *
 * @platform node
 * @tags network, smtp, mail, node
 */
export class Smtp extends Component {
  host = "localhost";
  port = 587;
  secure: "none" | "starttls" | "ssl" = "starttls";
  username = "";
  password = "";
  /** Default sender. */
  from = "";
  /** Name given in EHLO. */
  helo = "localhost";
  /** Milliseconds of silence before giving up. */
  timeout = 15000;
  /** Check the server's TLS certificate. */
  rejectUnauthorized = true;
  /** Sent after a mail is accepted: { sender, accepted, response }. */
  onSent: Handler | null = null;
  /** Sent when sending fails: { sender, error }. */
  onError: Handler | null = null;

  /**
   * Send one mail (Send).
   * @replies accepted: string[] - Recipients the server accepted.
   * @replies response: string - The server's answer to the mail.
   */
  sendMail({ reply, ...mail }: Mail & { reply?: Reply }): void {
    const from = mail.from || this.from;
    const recipients = [...list(mail.to), ...list(mail.cc), ...list(mail.bcc)];
    const emit = (h: Handler | null, event: string, p: Record<string, unknown>) => fire((to, a, q) => this.send(to, a, q), h, event, { sender: this.thingId, ...p });
    if (!from || recipients.length === 0) {
      const error = !from ? "no sender (from)" : "no recipients";
      emit(this.onError, "onError", { error });
      return this.reply(reply, { error });
    }
    this.defer(
      this.#converse({ ...mail, from }, recipients).then(
        (result) => {
          emit(this.onSent, "onSent", result);
          this.reply(reply, result);
        },
        (error: Error) => {
          emit(this.onError, "onError", { error: error.message });
          this.reply(reply, { error: error.message });
        },
      ),
    );
  }

  async #converse(mail: Mail & { from: string }, recipients: string[]): Promise<{ accepted: string[]; response: string }> {
    const tlsOptions = { host: this.host, servername: this.host, rejectUnauthorized: this.rejectUnauthorized };
    let socket: Socket = this.secure === "ssl" ? tlsConnect({ ...tlsOptions, port: this.port }) : netConnect({ host: this.host, port: this.port });
    socket.setTimeout(this.timeout, () => socket.destroy(new Error(`no answer from ${this.host} in ${this.timeout} ms`)));
    let reader = new ReplyReader(socket);
    const expect = async (codes: number[], what: string) => {
      const r = await reader.next();
      if (!codes.includes(r.code)) throw new Error(`${what}: ${r.code} ${r.text}`);
      return r;
    };
    const say = (line: string) => socket.write(`${line}\r\n`);
    try {
      await expect([220], "greeting");
      say(`EHLO ${this.helo}`);
      let ehlo = await expect([250], "EHLO");
      if (this.secure === "starttls") {
        if (!/^STARTTLS/im.test(ehlo.text)) throw new Error("the server does not offer STARTTLS");
        say("STARTTLS");
        await expect([220], "STARTTLS");
        socket.removeAllListeners("data");
        socket = tlsConnect({ ...tlsOptions, socket });
        socket.setTimeout(this.timeout, () => socket.destroy(new Error("timeout")));
        reader = new ReplyReader(socket);
        say(`EHLO ${this.helo}`);
        ehlo = await expect([250], "EHLO");
      }
      if (this.username) {
        const auth = /^AUTH[ =](.*)$/im.exec(ehlo.text)?.[1]?.toUpperCase() ?? "";
        if (/\bPLAIN\b/.test(auth) || !/\bLOGIN\b/.test(auth)) {
          say(`AUTH PLAIN ${b64(`\0${this.username}\0${this.password}`)}`);
          await expect([235], "AUTH");
        } else {
          say("AUTH LOGIN");
          await expect([334], "AUTH");
          say(b64(this.username));
          await expect([334], "AUTH");
          say(b64(this.password));
          await expect([235], "AUTH");
        }
      }
      say(`MAIL FROM:<${bareAddress(mail.from)}>`);
      await expect([250], "MAIL FROM");
      const accepted: string[] = [];
      for (const r of recipients) {
        say(`RCPT TO:<${bareAddress(r)}>`);
        const answer = await reader.next();
        if (answer.code === 250 || answer.code === 251) accepted.push(bareAddress(r));
      }
      if (accepted.length === 0) throw new Error("no recipient was accepted");
      say("DATA");
      await expect([354], "DATA");
      const body = buildMessage(mail).replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
      socket.write(`${body}${body.endsWith("\r\n") ? "" : "\r\n"}.\r\n`);
      const done = await expect([250], "message");
      say("QUIT");
      await reader.next().catch(() => undefined);
      return { accepted, response: done.text };
    } finally {
      socket.end();
      socket.destroy();
    }
  }
}

export default Smtp;
