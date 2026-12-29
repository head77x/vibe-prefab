// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runEmailConformance } from "../../interfaces/email.testkit.js";
import { EmailMemory } from "./index.js";

const MAIL = { thing: "mail", component: "email" };

runEmailConformance("email-memory", EmailMemory, () => ({}));

test("email-memory: list returns recorded messages and clear drops them", async () => {
  const t = createTestProgram([{ id: "mail", components: [{ key: "email", type: EmailMemory, props: { from: "noreply@example.com" } }] }]);
  await t.request(MAIL, "sendMail", { to: ["Ada@Example.COM", "bob@example.com"], subject: "Code", text: "Your code is 123456", html: "<b>123456</b>", reply: t.replyTo("sent") });
  assert.equal(typeof t.payloads("sent")[0]?.messageId, "string");
  await t.request(MAIL, "list", { reply: t.replyTo("listed") });
  const messages = t.payloads("listed")[0]?.messages as { to: string[]; subject: string; text: string; html?: string; from: string }[];
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0]?.to, ["ada@example.com", "bob@example.com"]);
  assert.equal(messages[0]?.subject, "Code");
  assert.equal(messages[0]?.text, "Your code is 123456");
  assert.equal(messages[0]?.html, "<b>123456</b>");
  assert.equal(messages[0]?.from, "noreply@example.com");
  await t.request(MAIL, "sendMail", { to: "ada@example.com", subject: "Named", text: "Hi", from: "Wok.AI <Help@Example.COM>", reply: t.replyTo("named") });
  await t.request(MAIL, "list", { reply: t.replyTo("listed2") });
  const named = (t.payloads("listed2")[0]?.messages as { from: string }[]).at(-1);
  assert.equal(named?.from, "Wok.AI <help@example.com>");
  await t.request(MAIL, "clear", { reply: t.replyTo("cleared") });
  assert.equal(t.payloads("cleared")[0]?.cleared, 2);
  await t.request(MAIL, "list", { reply: t.replyTo("empty") });
  assert.deepEqual(t.payloads("empty")[0]?.messages, []);
  assert.deepEqual(t.errors, []);
});
