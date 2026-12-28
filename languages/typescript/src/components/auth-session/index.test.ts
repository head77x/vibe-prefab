// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { AuthSession } from "./index.js";

const AUTH = { thing: "auth", component: "auth" };

test("auth-session: hashes passwords, signs tokens, and checks tenant roles", async () => {
  const t = createTestProgram([
    { id: "auth", components: [{ key: "auth", type: AuthSession, props: { secret: "test-secret", issuer: "prefab", iterations: 1000, rolePermissions: { editor: ["notes.write"] } } }] },
  ]);
  await t.request(AUTH, "hashPassword", { password: "correct horse", reply: t.replyTo("hashed") });
  const hash = String(t.payloads("hashed")[0]?.hash);
  assert.match(hash, /^pbkdf2\$sha256\$1000\$/);
  await t.request(AUTH, "verifyPassword", { password: "correct horse", hash, reply: t.replyTo("good") });
  await t.request(AUTH, "verifyPassword", { password: "wrong", hash, reply: t.replyTo("bad") });
  assert.equal(t.payloads("good")[0]?.ok, true);
  assert.equal(t.payloads("bad")[0]?.ok, false);

  await t.request(AUTH, "sign", { claims: { sub: "u1", tenant: "acme", roles: ["editor"] }, reply: t.replyTo("signed") });
  const token = String(t.payloads("signed")[0]?.token);
  await t.request(AUTH, "verify", { token, reply: t.replyTo("claims") });
  assert.equal((t.payloads("claims")[0]?.claims as { sub: string }).sub, "u1");

  await t.request(AUTH, "check", { token, tenant: "acme", permission: "notes.write", reply: t.replyTo("allowed") });
  await t.request(AUTH, "check", { token, tenant: "other", reply: t.replyTo("denied") });
  await t.request(AUTH, "check", { token, permission: "notes.delete", reply: t.replyTo("nope") });
  assert.equal(t.payloads("allowed")[0]?.allowed, true);
  assert.equal(t.payloads("denied")[0]?.allowed, false);
  assert.equal(t.payloads("nope")[0]?.allowed, false);

  await t.request(AUTH, "verify", { token: `${token}x`, reply: t.replyTo("forged") });
  assert.match(String(t.payloads("forged")[0]?.error), /signature|JWT/);
  assert.deepEqual(t.errors, []);
});
