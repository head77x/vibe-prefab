// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { XmlCodec, type XmlElement } from "./index.js";

const X = { thing: "x", component: "xml" };
const setup = () => createTestProgram([{ id: "x", components: [{ key: "xml", type: XmlCodec }] }]);

test("xml-codec: parses prefixes, attributes, entities, CDATA, and Korean text, and writes it back", async () => {
  const t = setup();
  const source = `<?xml version="1.0"?><!-- note --><w:p xmlns:w="urn:w" w:val='a &amp; b'><w:t>한글 &lt;ok&gt; &#x41;</w:t><![CDATA[<raw>]]><w:br/></w:p>`;
  await t.request(X, "parse", { text: source, reply: t.replyTo("parsed") });
  const root = t.payloads("parsed")[0]?.root as XmlElement;
  assert.deepEqual(root, {
    name: "w:p",
    attrs: { "xmlns:w": "urn:w", "w:val": "a & b" },
    children: [{ name: "w:t", attrs: {}, children: ["한글 <ok> A"] }, "<raw>", { name: "w:br", attrs: {}, children: [] }],
  });
  await t.request(X, "write", { root, reply: t.replyTo("written") });
  const text = t.payloads("written")[0]?.text as string;
  assert.equal(text, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:p xmlns:w="urn:w" w:val="a &amp; b"><w:t>한글 &lt;ok&gt; A</w:t>&lt;raw&gt;<w:br/></w:p>`);
  await t.request(X, "parse", { text, reply: t.replyTo("again") });
  assert.deepEqual(t.payloads("again")[0]?.root, { ...root, children: [root.children[0], "<raw>", root.children[2]] });
});

test("xml-codec: reads UTF-16 bytes, and answers errors for bad XML and bad names", async () => {
  const t = setup();
  const utf16 = new Uint8Array([0xff, 0xfe, ...Array.from("<a>가</a>").flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]);
  await t.request(X, "parse", { bytes: utf16, reply: t.replyTo("u16") });
  assert.deepEqual(t.payloads("u16")[0]?.root, { name: "a", attrs: {}, children: ["가"] });
  await t.request(X, "parse", { text: "<a><b></a>", reply: t.replyTo("bad") });
  assert.match(String(t.payloads("bad")[0]?.error), /Expected|not closed/);
  await t.request(X, "write", { root: { name: "bad name", attrs: {}, children: [] }, reply: t.replyTo("name") });
  assert.match(String(t.payloads("name")[0]?.error), /not an element name/);
  assert.deepEqual(t.errors, []);
});
