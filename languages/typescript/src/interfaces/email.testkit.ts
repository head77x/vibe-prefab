// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram } from "../framework/testing.js";

const MAIL = { thing: "mail", component: "email" };

/**
 * Shared conformance tests for the email interface. `props` must give a sender that can deliver
 * (email-memory needs only from; email-ses needs a mock endpoint and credentials).
 */
export function runEmailConformance(name: string, type: ComponentClass, props: () => Record<string, unknown> | Promise<Record<string, unknown>>): void {
  const setup = async () => {
    const given = await props();
    const t = createTestProgram([{ id: "mail", components: [{ key: "email", type, props: { from: "noreply@example.com", ...given } }] }]);
    const ask = async (payload: Record<string, unknown>) => {
      const before = t.received.length;
      await t.request(MAIL, "sendMail", { ...payload, reply: t.replyTo("answer") });
      return t.received.slice(before).find((r) => r.action === "answer")?.payload as { messageId?: string; error?: string } | undefined;
    };
    return { t, ask };
  };

  test(`${name}: sendMail answers a message id`, async () => {
    const { t, ask } = await setup();
    const answer = await ask({ to: "User@Example.COM", subject: "Hello", text: "Plain body", html: "<p>Plain body</p>", replyTo: "help@example.com" });
    assert.equal(answer?.error, undefined);
    assert.equal(typeof answer?.messageId, "string");
    assert.ok((answer?.messageId ?? "").length > 0);
    assert.deepEqual(t.errors, []);
  });

  test(`${name}: a missing recipient, subject, or body answers an error`, async () => {
    const { ask } = await setup();
    assert.match(String((await ask({ subject: "Hello", text: "Body" }))?.error), /to/);
    assert.match(String((await ask({ to: "user@example.com", text: "Body" }))?.error), /subject/);
    assert.match(String((await ask({ to: "user@example.com", subject: "Hello" }))?.error), /text/);
    assert.match(String((await ask({ to: "not-an-email", subject: "Hello", text: "Body" }))?.error), /to/);
  });
}
