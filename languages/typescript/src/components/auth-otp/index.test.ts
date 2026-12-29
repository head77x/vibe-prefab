// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { AuthOtp } from "./index.js";
import { DatabaseMemory } from "../database-memory/index.js";
import { EmailMemory } from "../email-memory/index.js";

const OTP = { thing: "auth", component: "otp" };
const MAIL = { thing: "mail", component: "email" };
const DB = { thing: "db", component: "database" };

function setup(props: Record<string, unknown> = {}) {
  return createTestProgram([
    { id: "db", components: [{ key: "database", type: DatabaseMemory, props: { tables: [{ name: "otp", partitionKey: "email" }] } }] },
    { id: "mail", components: [{ key: "email", type: EmailMemory, props: { from: "noreply@example.com" } }] },
    { id: "auth", components: [{ key: "otp", type: AuthOtp, props: { secret: "otp-secret", cooldownSeconds: 0, ...props } }] },
  ]);
}

async function lastCode(t: ReturnType<typeof setup>): Promise<string> {
  await t.request(MAIL, "list", { reply: t.replyTo("mails") });
  const messages = t.payloads("mails").at(-1)?.messages as { text: string }[];
  const match = /\b(\d{6})\b/.exec(messages.at(-1)?.text ?? "");
  assert.ok(match, "the email should contain a 6-digit code");
  return match[1] as string;
}

test("auth-otp: request then verify succeeds once, and the stored item has no plaintext code", async () => {
  const t = setup();
  await t.request(OTP, "requestCode", { email: "Ada@Example.COM", reply: t.replyTo("requested") });
  assert.equal(t.payloads("requested")[0]?.email, "ada@example.com");
  assert.equal(typeof t.payloads("requested")[0]?.expiresAt, "number");
  const code = await lastCode(t);
  await t.request(DB, "get", { table: "otp", key: { email: "ada@example.com" }, reply: t.replyTo("stored") });
  const item = t.payloads("stored")[0]?.item as Record<string, unknown>;
  assert.equal(item.email, "ada@example.com");
  assert.equal(typeof item.hash, "string");
  assert.equal(typeof item.salt, "string");
  assert.equal(typeof item.ttl, "number");
  assert.equal(JSON.stringify(item).includes(code), false);
  await t.request(OTP, "verifyCode", { email: "ada@example.com", code, reply: t.replyTo("ok") });
  assert.equal(t.payloads("ok")[0]?.ok, true);
  assert.equal(t.payloads("ok")[0]?.email, "ada@example.com");
  await t.request(OTP, "verifyCode", { email: "ada@example.com", code, reply: t.replyTo("again") });
  assert.match(String(t.payloads("again")[0]?.error), /No code|pending/);
  await t.request(DB, "get", { table: "otp", key: { email: "ada@example.com" }, reply: t.replyTo("gone") });
  assert.equal(t.payloads("gone")[0]?.item, null);
  assert.deepEqual(t.errors, []);
});

test("auth-otp: email lookup is case-insensitive", async () => {
  const t = setup();
  await t.request(OTP, "requestCode", { email: "  User@Example.COM ", reply: t.replyTo("requested") });
  const code = await lastCode(t);
  await t.request(OTP, "verifyCode", { email: "user@example.com", code, reply: t.replyTo("ok") });
  assert.equal(t.payloads("ok")[0]?.ok, true);
});

test("auth-otp: wrong codes lock the challenge after maxAttempts", async () => {
  const t = setup({ maxAttempts: 5 });
  await t.request(OTP, "requestCode", { email: "user@example.com", reply: t.replyTo("requested") });
  const code = await lastCode(t);
  const wrong = code === "000000" ? "000001" : "000000";
  for (let i = 1; i <= 4; i++) {
    await t.request(OTP, "verifyCode", { email: "user@example.com", code: wrong, reply: t.replyTo(`miss${i}`) });
    assert.match(String(t.payloads(`miss${i}`)[0]?.error), /does not match/);
  }
  await t.request(OTP, "verifyCode", { email: "user@example.com", code: wrong, reply: t.replyTo("locked") });
  assert.match(String(t.payloads("locked")[0]?.error), /Too many attempts/);
  await t.request(OTP, "verifyCode", { email: "user@example.com", code, reply: t.replyTo("after") });
  assert.match(String(t.payloads("after")[0]?.error), /No code|pending|Too many/);
});

test("auth-otp: an expired code is rejected", async () => {
  const t = setup({ ttlSeconds: 0 });
  await t.request(OTP, "requestCode", { email: "user@example.com", reply: t.replyTo("requested") });
  const code = await lastCode(t);
  await t.request(OTP, "verifyCode", { email: "user@example.com", code, reply: t.replyTo("expired") });
  assert.match(String(t.payloads("expired")[0]?.error), /expired/i);
});

test("auth-otp: PK/SK tables store ttl challenges and HTML mail includes the code", async () => {
  const t = createTestProgram([
    { id: "db", components: [{ key: "database", type: DatabaseMemory, props: { tables: [{ name: "main", partitionKey: "PK", sortKey: "SK" }] } }] },
    { id: "mail", components: [{ key: "email", type: EmailMemory, props: { from: "Wok.AI <noreply@example.com>" } }] },
    { id: "auth", components: [{ key: "otp", type: AuthOtp, props: {
      secret: "otp-secret",
      cooldownSeconds: 0,
      table: "main",
      partitionKey: "PK",
      sortKey: "SK",
      keyPrefix: "OTP#",
      sortValue: "CHALLENGE",
      subject: "Code {{code}}",
      textTemplate: "Your code is {{code}}. It expires in {{minutes}} minutes.",
      htmlTemplate: "<p>Your code is <strong>{{code}}</strong>. It expires in {{minutes}} minutes.</p>",
    } }] },
  ]);
  await t.request(OTP, "requestCode", { email: "Ada@Example.COM", reply: t.replyTo("requested") });
  assert.equal(t.payloads("requested")[0]?.email, "ada@example.com");
  await t.request(MAIL, "list", { reply: t.replyTo("mails") });
  const messages = t.payloads("mails").at(-1)?.messages as { subject: string; text: string; html?: string; from: string }[];
  const code = /\b(\d{6})\b/.exec(messages.at(-1)?.text ?? "")?.[1];
  assert.ok(code);
  assert.equal(messages.at(-1)?.subject, `Code ${code}`);
  assert.match(messages.at(-1)?.html ?? "", new RegExp(code as string));
  assert.equal(messages.at(-1)?.from, "Wok.AI <noreply@example.com>");
  await t.request(DB, "get", { table: "main", key: { PK: "OTP#ada@example.com", SK: "CHALLENGE" }, reply: t.replyTo("stored") });
  const item = t.payloads("stored")[0]?.item as Record<string, unknown>;
  assert.equal(item.PK, "OTP#ada@example.com");
  assert.equal(item.SK, "CHALLENGE");
  assert.equal(item.email, "ada@example.com");
  assert.equal(typeof item.ttl, "number");
  assert.equal(JSON.stringify(item).includes(code as string), false);
  await t.request(OTP, "verifyCode", { email: "ada@example.com", code, reply: t.replyTo("ok") });
  assert.equal(t.payloads("ok")[0]?.ok, true);
  await t.request(DB, "get", { table: "main", key: { PK: "OTP#ada@example.com", SK: "CHALLENGE" }, reply: t.replyTo("gone") });
  assert.equal(t.payloads("gone")[0]?.item, null);
  assert.deepEqual(t.errors, []);
});

test("auth-otp: a second request inside the cooldown is refused", async () => {
  const t = setup({ cooldownSeconds: 3600 });
  await t.request(OTP, "requestCode", { email: "user@example.com", reply: t.replyTo("first") });
  assert.equal(t.payloads("first")[0]?.error, undefined);
  await t.request(OTP, "requestCode", { email: "USER@example.com", reply: t.replyTo("second") });
  assert.match(String(t.payloads("second")[0]?.error), /Wait/);
  await t.request(MAIL, "list", { reply: t.replyTo("mails") });
  assert.equal((t.payloads("mails")[0]?.messages as unknown[]).length, 1);
});
