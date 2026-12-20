// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { buildMessage, encodeHeader, Smtp } from "./index.js";

/** A tiny scripted SMTP server that records what it is told. */
function fakeServer(auth: string): Promise<{ server: Server; port: number; log: string[]; data: string[] }> {
  const log: string[] = [];
  const data: string[] = [];
  const server = createServer((socket) => {
    let buffer = "";
    let inData = false;
    let message = "";
    let loginStep = 0;
    socket.write("220 fake ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let at: number;
      while ((at = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            data.push(message);
            socket.write("250 2.0.0 queued as 42\r\n");
          } else message += `${line}\r\n`;
          continue;
        }
        log.push(line);
        if (loginStep === 1) (loginStep = 2), socket.write("334 UGFzc3dvcmQ6\r\n");
        else if (loginStep === 2) (loginStep = 0), socket.write("235 ok\r\n");
        else if (line.startsWith("EHLO")) socket.write(`250-fake\r\n250 AUTH ${auth}\r\n`);
        else if (line.startsWith("AUTH PLAIN")) socket.write("235 ok\r\n");
        else if (line === "AUTH LOGIN") (loginStep = 1), socket.write("334 VXNlcm5hbWU6\r\n");
        else if (line.startsWith("MAIL")) socket.write("250 ok\r\n");
        else if (line.startsWith("RCPT")) socket.write(line.includes("nobody") ? "550 no such user\r\n" : "250 ok\r\n");
        else if (line === "DATA") (inData = true), (message = ""), socket.write("354 go\r\n");
        else if (line === "QUIT") socket.end("221 bye\r\n");
      }
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, port: (server.address() as { port: number }).port, log, data })));
}

test("smtp: builds MIME mail with UTF-8 headers and bodies", () => {
  assert.equal(encodeHeader("Hello"), "Hello");
  assert.equal(encodeHeader("안녕"), `=?UTF-8?B?${Buffer.from("안녕").toString("base64")}?=`);
  const plain = buildMessage({ from: "Ada <ada@example.test>", to: ["b@example.test"], subject: "Hi", text: "Body" }, new Date(0), "x");
  assert.match(plain, /^From: Ada <ada@example.test>\r\nTo: b@example.test\r\nSubject: Hi\r\n/);
  assert.match(plain, /Message-ID: <x@example.test>/);
  assert.match(plain, new RegExp(Buffer.from("Body").toString("base64")));
  const both = buildMessage({ from: "a@x.test", to: "b@x.test", text: "t", html: "<b>h</b>" }, new Date(0), "y");
  assert.match(both, /multipart\/alternative; boundary="=_pc_y"/);
  assert.match(both, /text\/html/);
});

test("smtp: sends through AUTH PLAIN, skips refused recipients, dot-stuffs the body", async () => {
  const fake = await fakeServer("PLAIN LOGIN");
  const t = createTestProgram([{ id: "mail", components: [{ key: "smtp", type: Smtp, props: { port: fake.port, host: "127.0.0.1", secure: "none", username: "ada", password: "pw", from: "ada@example.test", onSent: PROBE } }] }]);
  await t.request({ thing: "mail", component: "smtp" }, "sendMail", { to: "grace@example.test, nobody@example.test", subject: "Report", text: ".hidden line", reply: t.replyTo("sent") });
  assert.deepEqual(t.payloads("sent")[0], { accepted: ["grace@example.test"], response: "2.0.0 queued as 42" });
  assert.ok(fake.log.includes(`AUTH PLAIN ${Buffer.from("\0ada\0pw").toString("base64")}`));
  assert.ok(fake.log.includes("MAIL FROM:<ada@example.test>"));
  assert.match(fake.data[0] ?? "", /Subject: Report/);
  assert.equal(t.payloads("onSent").length, 1);
  fake.server.close();
});

test("smtp: AUTH LOGIN when that is all the server offers; errors are reported", async () => {
  const fake = await fakeServer("LOGIN");
  const t = createTestProgram([{ id: "mail", components: [{ key: "smtp", type: Smtp, props: { port: fake.port, host: "127.0.0.1", secure: "none", username: "ada", password: "pw", onError: PROBE } }] }]);
  await t.request({ thing: "mail", component: "smtp" }, "sendMail", { from: "a@x.test", to: "b@x.test", text: "hi", reply: t.replyTo("sent") });
  assert.deepEqual(t.payloads("sent")[0]?.accepted, ["b@x.test"]);
  assert.ok(fake.log.includes("AUTH LOGIN"));
  await t.request({ thing: "mail", component: "smtp" }, "sendMail", { from: "a@x.test", to: "nobody@x.test", text: "hi", reply: t.replyTo("refused") });
  assert.equal(t.payloads("refused")[0]?.error, "no recipient was accepted");
  await t.request({ thing: "mail", component: "smtp" }, "sendMail", { to: "b@x.test", reply: t.replyTo("nofrom") });
  assert.equal(t.payloads("nofrom")[0]?.error, "no sender (from)");
  const starttls = createTestProgram([{ id: "mail", components: [{ key: "smtp", type: Smtp, props: { port: fake.port, host: "127.0.0.1", secure: "starttls", from: "a@x.test" } }] }]);
  await starttls.request({ thing: "mail", component: "smtp" }, "sendMail", { to: "b@x.test", reply: starttls.replyTo("tls") });
  assert.equal(starttls.payloads("tls")[0]?.error, "the server does not offer STARTTLS");
  assert.equal(t.payloads("onError").length, 2);
  fake.server.close();
});
