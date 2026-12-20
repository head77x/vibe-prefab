// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { FrontMatterCodec } from "./index.js";

const C = { thing: "c", component: "codec" };
const setup = (props: Record<string, unknown> = {}) => createTestProgram([{ id: "c", components: [{ key: "codec", type: FrontMatterCodec, props }] }]);

test("encodes fields in order, list fields comma-separated, then a blank line and the body", async () => {
  const t = setup();
  await t.request(C, "encode", { document: { title: " two\nlines ", tags: [" x ", "a,b", "", "x"], created: "c", body: "- milk" }, reply: t.replyTo("out") });
  assert.deepEqual(t.payloads("out"), [{ text: "---\ntitle: two lines\ntags: x, ab\ncreated: c\n---\n\n- milk" }]);
});

test("decode reads encoded text back, including CRLF files and bodies containing ---", async () => {
  const t = setup();
  const document = { title: "제목 ✓", tags: ["a", "b"], created: "2026-11-28T12:00:00.000Z", body: "line 1\n\n---\nline 2\n" };
  await t.request(C, "encode", { document, reply: t.replyTo("encoded") });
  const text = t.payloads("encoded")[0]?.text as string;
  await t.request(C, "decode", { entries: [{ key: "k", text }, { key: "w", text: "---\r\ntitle: Win\r\n---\r\n\r\nbody" }], reply: t.replyTo("decoded") });
  const [first, second] = t.payloads("decoded")[0]?.documents as Record<string, unknown>[];
  assert.deepEqual(first, { key: "k", ...document });
  assert.equal(second?.title, "Win");
  assert.equal(second?.body, "body");
});

test("plain Markdown without front matter takes its title from the first line, or the key", async () => {
  const t = setup();
  await t.request(C, "decode", { entries: [{ key: "ideas", text: "# Ideas\n\nwrite units" }, { key: "empty", text: "" }], reply: t.replyTo("d") });
  assert.deepEqual(t.payloads("d")[0]?.documents, [
    { key: "ideas", title: "Ideas", tags: [], created: "", body: "# Ideas\n\nwrite units" },
    { key: "empty", title: "empty", tags: [], created: "", body: "" },
  ]);
});

test("a required field that is empty answers with an error; other field sets work too", async () => {
  const t = setup();
  await t.request(C, "encode", { document: { title: " ", body: "" }, reply: t.replyTo("bad") });
  assert.match(String(t.payloads("bad")[0]?.error), /"title" field must not be empty/);
  const custom = setup({ fields: ["name", "labels"], listFields: ["labels"], requiredFields: [], titleField: "" });
  await custom.request(C, "encode", { document: { name: "n", labels: ["x"], body: "b" }, reply: custom.replyTo("out") });
  assert.deepEqual(custom.payloads("out"), [{ text: "---\nname: n\nlabels: x\n---\n\nb" }]);
});
