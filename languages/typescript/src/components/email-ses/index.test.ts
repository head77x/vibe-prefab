// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runEmailConformance } from "../../interfaces/email.testkit.js";
import { EmailSes } from "./index.js";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

type SesCall = { path: string; authorization: string; body: Record<string, unknown> };

/** A tiny SES v2 server: POST /v2/email/outbound-emails answers a MessageId. */
async function startSesMock(options: { fail?: boolean } = {}): Promise<{ endpoint: string; calls: SesCall[]; close: () => Promise<void> }> {
  const calls: SesCall[] = [];
  const server: Server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
      calls.push({ path: url.pathname, authorization: String(req.headers.authorization ?? ""), body });
      if (options.fail) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: "Email address is not verified." }));
        return;
      }
      if (req.method === "POST" && url.pathname === "/v2/email/outbound-emails") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ MessageId: `ses-${calls.length}` }));
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ message: "not found" }));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  server.unref();
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    endpoint: `http://127.0.0.1:${port}`,
    calls,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

runEmailConformance("email-ses", EmailSes, async () => {
  const mock = await startSesMock();
  return { endpoint: mock.endpoint, region: "us-east-1", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret", from: "noreply@example.com" };
});

test("email-ses: posts a signed SES v2 SendEmail payload", async () => {
  const mock = await startSesMock();
  const t = createTestProgram([
    { id: "mail", components: [{ key: "email", type: EmailSes, props: { from: "noreply@example.com", endpoint: mock.endpoint, accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret" } }] },
  ]);
  await t.request({ thing: "mail", component: "email" }, "sendMail", {
    to: "User@Example.COM",
    subject: "Hello",
    text: "Plain",
    html: "<p>Plain</p>",
    replyTo: "help@example.com",
    reply: t.replyTo("sent"),
  });
  assert.equal(t.payloads("sent")[0]?.messageId, "ses-1");
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0]?.path, "/v2/email/outbound-emails");
  assert.match(mock.calls[0]?.authorization ?? "", /AWS4-HMAC-SHA256/);
  assert.deepEqual(mock.calls[0]?.body, {
    FromEmailAddress: "noreply@example.com",
    Destination: { ToAddresses: ["user@example.com"] },
    ReplyToAddresses: ["help@example.com"],
    Content: {
      Simple: {
        Subject: { Data: "Hello", Charset: "UTF-8" },
        Body: { Text: { Data: "Plain", Charset: "UTF-8" }, Html: { Data: "<p>Plain</p>", Charset: "UTF-8" } },
      },
    },
  });
  await mock.close();
  assert.deepEqual(t.errors, []);
});

test("email-ses: a display-name sender is kept in FromEmailAddress", async () => {
  const mock = await startSesMock();
  const t = createTestProgram([
    { id: "mail", components: [{ key: "email", type: EmailSes, props: { from: "Wok.AI <noreply@example.com>", endpoint: mock.endpoint, accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret" } }] },
  ]);
  await t.request({ thing: "mail", component: "email" }, "sendMail", { to: "user@example.com", subject: "Hello", text: "Plain", reply: t.replyTo("sent") });
  assert.equal(t.payloads("sent")[0]?.messageId, "ses-1");
  assert.equal(mock.calls[0]?.body.FromEmailAddress, "Wok.AI <noreply@example.com>");
  await mock.close();
  assert.deepEqual(t.errors, []);
});

test("email-ses: an SES error answers { error }", async () => {
  const mock = await startSesMock({ fail: true });
  const t = createTestProgram([
    { id: "mail", components: [{ key: "email", type: EmailSes, props: { from: "noreply@example.com", endpoint: mock.endpoint, accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret" } }] },
  ]);
  await t.request({ thing: "mail", component: "email" }, "sendMail", { to: "user@example.com", subject: "Hello", text: "Plain", reply: t.replyTo("sent") });
  assert.match(String(t.payloads("sent")[0]?.error), /not verified/);
  await mock.close();
});
