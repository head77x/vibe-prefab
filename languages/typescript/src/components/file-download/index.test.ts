// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { FileDownload } from "./index.js";

function fakeDocument() {
  const clicked: { href: string; download: string }[] = [];
  const document = {
    body: { appendChild: () => undefined },
    createElement: () => {
      const link = { href: "", download: "", style: {} as Record<string, string>, click: () => clicked.push({ href: link.href, download: link.download }), remove: () => undefined };
      return link;
    },
  };
  return { document, clicked };
}

test("saves text as a download with a cleaned-up file name", async () => {
  const { document, clicked } = fakeDocument();
  const t = createTestProgram([{ id: "d", components: [{ key: "download", type: FileDownload, props: { document } }] }]);
  await t.request({ thing: "d", component: "download" }, "save", { name: "my/site:1.html", text: "<p>한글</p>", reply: t.replyTo("saved") });
  assert.equal(clicked.length, 1);
  assert.equal(clicked[0]?.download, "my-site-1.html");
  assert.match(clicked[0]?.href ?? "", /^blob:/);
  assert.deepEqual(t.payloads("saved"), [{ saved: "my-site-1.html", bytes: 13 }]);
  await t.request({ thing: "d", component: "download" }, "save", { name: " ", text: "", reply: t.replyTo("bad") });
  assert.match(String(t.payloads("bad")[0]?.error), /name/);
});

test("opens text as a page in a new tab, and says when the browser blocks it", async () => {
  const opened: string[] = [];
  let allow = true;
  const document = { defaultView: { open: (url: string) => (allow ? (opened.push(url), {}) : null) } };
  const t = createTestProgram([{ id: "d", components: [{ key: "download", type: FileDownload, props: { document } }] }]);
  await t.request({ thing: "d", component: "download" }, "open", { text: "<p>app</p>", reply: t.replyTo("open") });
  allow = false;
  await t.request({ thing: "d", component: "download" }, "open", { text: "<p>app</p>", reply: t.replyTo("open") });
  assert.match(opened[0] ?? "", /^blob:/);
  assert.deepEqual(t.payloads("open"), [{ opened: true }, { opened: false, error: "The browser blocked the new tab." }]);
});
