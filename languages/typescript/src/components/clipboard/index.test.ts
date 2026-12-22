// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { Clipboard } from "./index.js";

test("clipboard: copies and pastes inside the Program when there is no system clipboard", async () => {
  const t = createTestProgram([{ id: "clip", components: [{ key: "clip", type: Clipboard, props: { system: false } }] }]);
  const CLIP = { thing: "clip", component: "clip" };
  await t.request(CLIP, "setText", { text: "TForm1", reply: t.replyTo("copied") });
  await t.request(CLIP, "getText", { reply: t.replyTo("pasted") });
  await t.request(CLIP, "clear");
  await t.request(CLIP, "getText", { reply: t.replyTo("empty") });
  assert.deepEqual(t.payloads("copied"), [{ ok: true }]);
  assert.deepEqual(t.payloads("pasted"), [{ text: "TForm1" }]);
  assert.deepEqual(t.payloads("empty"), [{ text: "" }]);
});

test("clipboard: copies rich HTML with plain text, and plain text clears the HTML", async () => {
  const t = createTestProgram([{ id: "clip", components: [{ key: "clip", type: Clipboard, props: { system: false } }] }]);
  const CLIP = { thing: "clip", component: "clip" };
  await t.request(CLIP, "setRichContent", { html: "<p><b>한글</b></p>", text: "한글", reply: t.replyTo("copied") });
  await t.request(CLIP, "getRichContent", { reply: t.replyTo("rich") });
  await t.request(CLIP, "getText", { reply: t.replyTo("plain") });
  await t.request(CLIP, "setText", { text: "only plain" });
  await t.request(CLIP, "getRichContent", { reply: t.replyTo("after") });
  await t.request(CLIP, "clear");
  await t.request(CLIP, "getRichContent", { reply: t.replyTo("cleared") });
  assert.deepEqual(t.payloads("copied"), [{ ok: true }]);
  assert.deepEqual(t.payloads("rich"), [{ html: "<p><b>한글</b></p>", text: "한글" }]);
  assert.deepEqual(t.payloads("plain"), [{ text: "한글" }]);
  assert.deepEqual(t.payloads("after"), [{ html: "", text: "only plain" }]);
  assert.deepEqual(t.payloads("cleared"), [{ html: "", text: "" }]);
});

test("clipboard: writes and reads rich content on the system clipboard, and falls back when rich write is refused", async () => {
  const originalNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalItem = Object.getOwnPropertyDescriptor(globalThis, "ClipboardItem");
  const written: { html?: Blob; text?: Blob } = {};
  let refuseRich = false;
  class FakeItem {
    types: string[];
    #data: Record<string, Blob>;
    constructor(data: Record<string, Blob>) {
      this.#data = data;
      this.types = Object.keys(data);
    }
    async getType(type: string) {
      const blob = this.#data[type];
      if (!blob) throw new Error("missing");
      return blob;
    }
  }
  Object.defineProperty(globalThis, "ClipboardItem", { configurable: true, value: FakeItem });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async () => undefined,
        readText: async () => "plain",
        write: async (items: FakeItem[]) => {
          if (refuseRich) throw new Error("denied");
          const item = items[0];
          if (!item) throw new Error("missing item");
          written.html = await item.getType("text/html");
          written.text = await item.getType("text/plain");
        },
        read: async () => [new FakeItem({ "text/html": new Blob(["<p>Hi</p>"], { type: "text/html" }), "text/plain": new Blob(["Hi"], { type: "text/plain" }) })],
      },
    },
  });
  try {
    const t = createTestProgram([{ id: "clip", components: [{ key: "clip", type: Clipboard }] }]);
    const CLIP = { thing: "clip", component: "clip" };
    await t.request(CLIP, "setRichContent", { html: "<p>Hi</p>", text: "Hi", reply: t.replyTo("copied") });
    await t.request(CLIP, "getRichContent", { reply: t.replyTo("rich") });
    assert.deepEqual(t.payloads("copied"), [{ ok: true }]);
    assert.equal(await written.html?.text(), "<p>Hi</p>");
    assert.equal(await written.text?.text(), "Hi");
    assert.deepEqual(t.payloads("rich"), [{ html: "<p>Hi</p>", text: "Hi" }]);
    refuseRich = true;
    await t.request(CLIP, "setRichContent", { html: "<p>No</p>", text: "No", reply: t.replyTo("fallback") });
    assert.deepEqual(t.payloads("fallback"), [{ ok: true }]);
    await t.request(CLIP, "getText", { reply: t.replyTo("text") });
    assert.deepEqual(t.payloads("text"), [{ text: "plain" }]);
  } finally {
    if (originalItem) Object.defineProperty(globalThis, "ClipboardItem", originalItem);
    else delete (globalThis as { ClipboardItem?: unknown }).ClipboardItem;
    if (originalNav) Object.defineProperty(globalThis, "navigator", originalNav);
  }
});

test("clipboard: uses the system clipboard when there is one", async () => {
  let stored = "";
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async (s: string) => void (stored = s), readText: async () => `${stored}!` } } });
  try {
    const t = createTestProgram([{ id: "clip", components: [{ key: "clip", type: Clipboard }] }]);
    await t.request({ thing: "clip", component: "clip" }, "setText", { text: "hi" });
    await t.request({ thing: "clip", component: "clip" }, "getText", { reply: t.replyTo("pasted") });
    assert.equal(stored, "hi");
    assert.deepEqual(t.payloads("pasted"), [{ text: "hi!" }]);
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
  }
});
