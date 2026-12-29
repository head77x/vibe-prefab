// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { DatabaseItem, DatabaseKey } from "../../interfaces/database.js";
import { normalizeEmail } from "../../interfaces/email.js";

const encoder = new TextEncoder();

type Challenge = {
  email: string;
  salt: string;
  hash: string;
  attempts: number;
  sentAt: number;
  expiresAt: number;
  ttl: number;
};

type Pending = { email: string; reply: Reply | null; code?: string; challenge?: Challenge };

/**
 * Passwordless email one-time codes. requestCode emails a 6-digit code; verifyCode checks it.
 * Only an HMAC-SHA256 of the code is stored. The default table is keyed by the lowercase email;
 * set partitionKey, sortKey, keyPrefix, and sortValue to keep challenges in a PK/SK single table.
 * After a successful verify the app looks the email up and signs the user in, or creates the account.
 *
 * @tags auth, otp, email, security
 */
export class AuthOtp extends Component {
  /** HMAC secret used to hash codes. */
  secret = "";
  /** Database table that holds challenges. Partition key is partitionKey. */
  table = "otp";
  /** Partition key of the challenge table. */
  partitionKey = "email";
  /** Sort key when the table has one (single-table DynamoDB). Empty means a partition-key-only table. */
  sortKey = "";
  /** Prefix written in front of the email as the partition value, such as OTP#. Empty stores the email itself. */
  keyPrefix = "";
  /** Sort-key value when sortKey is set. Empty uses the email. */
  sortValue = "";
  /** Seconds a code stays valid. Stored as ttl (Unix seconds) for DynamoDB TTL. */
  ttlSeconds = 600;
  /** Seconds to wait before requestCode may send another code to the same email. */
  cooldownSeconds = 30;
  /** Wrong guesses allowed before the challenge is discarded. */
  maxAttempts = 5;
  /** Subject of the email that carries the code. {{code}} and {{minutes}} are replaced. */
  subject = "Your sign-in code";
  /** Body of that email. {{code}} and {{minutes}} are replaced. */
  textTemplate = "Your sign-in code is {{code}}. It expires in {{minutes}} minutes.";
  /** Optional HTML body. {{code}} and {{minutes}} are replaced. Empty sends text only. */
  htmlTemplate = "";
  /** The database that stores OTP challenges. */
  database: Address = { thing: "db", component: "database" };
  /** The email component that delivers the code. */
  email: Address = { thing: "mail", component: "email" };

  /**
   * Create a code, store its hash, and email it. A second request inside the cooldown answers { error }.
   * @replies email: string - The normalized address the code was sent to.
   * @replies expiresAt: number - When the code stops working, as Unix milliseconds.
   */
  requestCode({ email, reply }: { email: string; reply?: Reply }): void {
    const normalized = normalizeEmail(email);
    if (!normalized) return this.reply(reply, { error: "email is not valid." });
    if (!this.secret) return this.reply(reply, { error: "secret is empty." });
    this.send(this.database, "get", {
      table: this.table,
      key: this.#key(normalized),
      reply: this.replyTo("onRequestGot", { email: normalized, reply: reply ?? null } satisfies Pending),
    });
  }

  /**
   * Check a code. A match consumes the challenge; too many misses discard it.
   * @replies ok: boolean - True when the code matched and was consumed.
   * @replies email: string - The normalized address, when the code matched.
   */
  verifyCode({ email, code, reply }: { email: string; code: string; reply?: Reply }): void {
    const normalized = normalizeEmail(email);
    if (!normalized) return this.reply(reply, { error: "email is not valid." });
    if (!this.secret) return this.reply(reply, { error: "secret is empty." });
    if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return this.reply(reply, { error: "code must be a 6-digit number." });
    this.send(this.database, "get", {
      table: this.table,
      key: this.#key(normalized),
      reply: this.replyTo("onVerifyGot", { email: normalized, reply: reply ?? null, code: code.trim() } satisfies Pending),
    });
  }

  /** From database: the existing challenge, if any, before a new code is sent. */
  onRequestGot({ item, error, context }: { item?: DatabaseItem | null; error?: string; context: Pending }): void {
    if (error) return this.reply(context.reply ?? undefined, { error });
    const now = Date.now();
    const existing = asChallenge(item, this.partitionKey);
    if (existing && existing.expiresAt > now && now - existing.sentAt < this.cooldownSeconds * 1000) {
      return this.reply(context.reply ?? undefined, { error: "Wait before requesting another code." });
    }
    this.defer(
      this.#issue(context.email, now).then(
        ({ code, challenge }) => {
          this.send(this.database, "put", {
            table: this.table,
            item: this.#item(challenge),
            reply: this.replyTo("onRequestPut", { ...context, code, challenge }),
          });
        },
        (failure: unknown) => this.reply(context.reply ?? undefined, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  /** From database: the challenge was stored; send the email. */
  onRequestPut({ error, context }: { error?: string; context: Pending }): void {
    if (error) return this.reply(context.reply ?? undefined, { error });
    const minutes = Math.max(1, Math.round(this.ttlSeconds / 60));
    const fill = (template: string) => template.replaceAll("{{code}}", context.code ?? "").replaceAll("{{minutes}}", String(minutes));
    const html = this.htmlTemplate ? fill(this.htmlTemplate) : undefined;
    this.send(this.email, "sendMail", {
      to: context.email,
      subject: fill(this.subject),
      text: fill(this.textTemplate),
      ...(html ? { html } : {}),
      reply: this.replyTo("onRequestSent", context),
    });
  }

  /** From email: the code was delivered, or the send failed and the challenge is removed. */
  onRequestSent({ error, context }: { error?: string; context: Pending }): void {
    if (error) {
      this.send(this.database, "delete", { table: this.table, key: this.#key(context.email) });
      return this.reply(context.reply ?? undefined, { error });
    }
    this.reply(context.reply ?? undefined, { email: context.email, expiresAt: context.challenge?.expiresAt });
  }

  /** From database: the stored challenge for a verify. */
  onVerifyGot({ item, error, context }: { item?: DatabaseItem | null; error?: string; context: Pending }): void {
    if (error) return this.reply(context.reply ?? undefined, { error });
    const now = Date.now();
    const challenge = asChallenge(item, this.partitionKey);
    if (!challenge) return this.reply(context.reply ?? undefined, { error: "No code is pending for this email." });
    if (challenge.expiresAt <= now) {
      this.send(this.database, "delete", {
        table: this.table,
        key: this.#key(context.email),
        reply: this.replyTo("onVerifyDone", { ...context, challenge }),
      });
      return;
    }
    this.defer(
      hashCode(this.secret, context.email, challenge.salt, context.code ?? "").then(
        (actual) => {
          if (equalHex(actual, challenge.hash)) {
            this.send(this.database, "delete", {
              table: this.table,
              key: this.#key(context.email),
              reply: this.replyTo("onVerifyConsumed", context),
            });
            return;
          }
          const attempts = challenge.attempts + 1;
          if (attempts >= this.maxAttempts) {
            this.send(this.database, "delete", {
              table: this.table,
              key: this.#key(context.email),
              reply: this.replyTo("onVerifyLocked", context),
            });
            return;
          }
          this.send(this.database, "put", {
            table: this.table,
            item: this.#item({ ...challenge, attempts }),
            reply: this.replyTo("onVerifyMiss", context),
          });
        },
        (failure: unknown) => this.reply(context.reply ?? undefined, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  /** From database: an expired challenge was removed. */
  onVerifyDone({ error, context }: { error?: string; context: Pending }): void {
    this.reply(context.reply ?? undefined, { error: error ?? "Code expired." });
  }

  /** From database: a matching code was consumed. */
  onVerifyConsumed({ error, context }: { error?: string; context: Pending }): void {
    if (error) return this.reply(context.reply ?? undefined, { error });
    this.reply(context.reply ?? undefined, { ok: true, email: context.email });
  }

  /** From database: too many misses; the challenge is gone. */
  onVerifyLocked({ error, context }: { error?: string; context: Pending }): void {
    this.reply(context.reply ?? undefined, { error: error ?? "Too many attempts." });
  }

  /** From database: a miss was counted. */
  onVerifyMiss({ error, context }: { error?: string; context: Pending }): void {
    this.reply(context.reply ?? undefined, { error: error ?? "Code does not match." });
  }

  async #issue(email: string, now: number): Promise<{ code: string; challenge: Challenge }> {
    const code = otpCode();
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashCode(this.secret, email, salt, code);
    const expiresAt = now + this.ttlSeconds * 1000;
    return { code, challenge: { email, salt, hash, attempts: 0, sentAt: now, expiresAt, ttl: Math.floor(expiresAt / 1000) } };
  }

  #key(email: string): DatabaseKey {
    const key: DatabaseKey = { [this.partitionKey]: `${this.keyPrefix}${email}` };
    if (this.sortKey) key[this.sortKey] = this.sortValue || email;
    return key;
  }

  #item(challenge: Challenge): DatabaseItem {
    return {
      ...this.#key(challenge.email),
      email: challenge.email,
      salt: challenge.salt,
      hash: challenge.hash,
      attempts: challenge.attempts,
      sentAt: challenge.sentAt,
      expiresAt: challenge.expiresAt,
      ttl: challenge.ttl,
    };
  }
}

function asChallenge(item: DatabaseItem | null | undefined, partitionKey: string): Challenge | undefined {
  if (!item) return undefined;
  const email = typeof item.email === "string" ? item.email : item[partitionKey];
  if (typeof email !== "string" || typeof item.salt !== "string" || typeof item.hash !== "string") return undefined;
  if (typeof item.attempts !== "number" || typeof item.sentAt !== "number" || typeof item.expiresAt !== "number" || typeof item.ttl !== "number") return undefined;
  return { email, salt: item.salt, hash: item.hash, attempts: item.attempts, sentAt: item.sentAt, expiresAt: item.expiresAt, ttl: item.ttl };
}

function otpCode(): string {
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0] ?? 0;
  } while (value >= limit);
  return String(value % 1_000_000).padStart(6, "0");
}

async function hashCode(secret: string, email: string, salt: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bits = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`${email}:${salt}:${code}`)));
  return hex(bits);
}

function equalHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default AuthOtp;
