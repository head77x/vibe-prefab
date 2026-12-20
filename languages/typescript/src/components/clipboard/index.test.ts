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
