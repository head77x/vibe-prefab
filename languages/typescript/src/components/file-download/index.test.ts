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

test("downloads bytes as a binary file, including base64 and an ArrayBuffer", async () => {
  const { document, clicked } = fakeDocument();
  const blobs: Blob[] = [];
  const original = URL.createObjectURL;
  URL.createObjectURL = ((blob: Blob) => {
    blobs.push(blob);
    return "blob:bin";
  }) as typeof URL.createObjectURL;
  try {
    const bytes = Uint8Array.from([0xff, 0xfe, 0x00, 0xd0, 0xcf]);
    const t = createTestProgram([{ id: "d", components: [{ key: "download", type: FileDownload, props: { document } }] }]);
    const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    await t.request({ thing: "d", component: "download" }, "downloadBytes", { name: "note.docx", bytes, type: mime, reply: t.replyTo("saved") });
    await t.request({ thing: "d", component: "download" }, "downloadBytes", { name: "from-b64.docx", bytes: btoa(String.fromCharCode(...bytes)), type: mime, reply: t.replyTo("saved") });
    await t.request({ thing: "d", component: "download" }, "downloadBytes", { name: "from-buffer.docx", bytes: bytes.buffer, type: mime, reply: t.replyTo("saved") });
    assert.deepEqual(clicked.map((link) => link.download), ["note.docx", "from-b64.docx", "from-buffer.docx"]);
    assert.equal(blobs[0]?.type, mime);
    assert.equal(blobs[0]?.type.includes("charset"), false);
    for (const blob of blobs) assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
    assert.deepEqual(t.payloads("saved").map((payload) => payload.bytes), [5, 5, 5]);
    await t.request({ thing: "d", component: "download" }, "downloadBytes", { name: "x.bin", bytes: "@@@", reply: t.replyTo("bad") });
    assert.match(String(t.payloads("bad")[0]?.error), /bytes/);
  } finally {
    URL.createObjectURL = original;
  }
});

test("hands files to the host where the page may not download, and says when it takes none", async () => {
  const taken: [string, string][] = [];
  let takes = true;
  const deliver = async (name: string, file: Blob) => {
    if (!takes) throw { code: "declined", message: "The viewer said no." };
    taken.push([name, await file.text()]);
  };
  const t = createTestProgram([{ id: "d", components: [{ key: "download", type: FileDownload, props: { deliver } }] }]);
  await t.request({ thing: "d", component: "download" }, "save", { name: "a:b.txt", text: "log", type: "text/plain", reply: t.replyTo("saved") });
  takes = false;
  await t.request({ thing: "d", component: "download" }, "save", { name: "c.txt", text: "log", reply: t.replyTo("saved") });
  assert.deepEqual(taken, [["a-b.txt", "log"]]);
  assert.deepEqual(t.payloads("saved"), [{ saved: "a-b.txt", bytes: 3 }, { error: "The viewer said no." }]);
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
