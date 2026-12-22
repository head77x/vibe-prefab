// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { OoxmlPackageCodec, type OoxmlPackage } from "./index.js";

const P = { thing: "p", component: "package" };
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

test("ooxml-package: reads content types and relationships into parts, and writes them back", async () => {
  const t = createTestProgram([{ id: "p", components: [{ key: "package", type: OoxmlPackageCodec }] }]);
  const files = {
    "[Content_Types].xml": enc(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/main+xml"/></Types>`),
    "_rels/.rels": enc(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="officeDocument" Target="word/document.xml"/></Relationships>`),
    "word/_rels/document.xml.rels": enc(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rImg" Type="image" Target="media/a.png"/><Relationship Id="rUp" Type="other" Target="../docProps/app.xml"/><Relationship Id="rWeb" Type="hyperlink" Target="https://example.com/" TargetMode="External"/></Relationships>`),
    "word/document.xml": enc("<w:document/>"),
    "word/media/a.png": new Uint8Array([1, 2, 3]),
    "docProps/app.xml": enc("<Properties/>"),
  };
  await t.request(P, "read", { files, reply: t.replyTo("read") });
  const pkg = t.payloads("read")[0]?.package as OoxmlPackage;
  assert.deepEqual(Object.keys(pkg.parts).sort(), ["docProps/app.xml", "word/document.xml", "word/media/a.png"]);
  assert.equal(pkg.parts["word/document.xml"]?.contentType, "application/main+xml");
  assert.equal(pkg.parts["word/media/a.png"]?.contentType, "image/png");
  assert.deepEqual(pkg.rels["word/document.xml"], [
    { id: "rImg", type: "image", target: "word/media/a.png" },
    { id: "rUp", type: "other", target: "docProps/app.xml" },
    { id: "rWeb", type: "hyperlink", target: "https://example.com/", external: true },
  ]);
  await t.request(P, "write", { package: pkg, reply: t.replyTo("written") });
  const out = t.payloads("written")[0]?.files as Record<string, Uint8Array>;
  assert.match(dec(out["word/_rels/document.xml.rels"]!), /Target="media\/a.png"/);
  assert.match(dec(out["word/_rels/document.xml.rels"]!), /Target="..\/docProps\/app.xml"/);
  assert.match(dec(out["word/_rels/document.xml.rels"]!), /TargetMode="External"/);
  assert.match(dec(out["[Content_Types].xml"]!), /PartName="\/word\/media\/a.png" ContentType="image\/png"/);
  await t.request(P, "read", { files: out, reply: t.replyTo("again") });
  assert.deepEqual(t.payloads("again")[0]?.package, pkg);
  await t.request(P, "read", { files: { "a.txt": enc("x") }, reply: t.replyTo("bad") });
  assert.match(String(t.payloads("bad")[0]?.error), /Content_Types/);
  await t.request(P, "write", { package: { parts: {}, rels: { "missing.xml": [] } }, reply: t.replyTo("orphan") });
  assert.match(String(t.payloads("orphan")[0]?.error), /not a part/);
  assert.deepEqual(t.errors, []);
});
