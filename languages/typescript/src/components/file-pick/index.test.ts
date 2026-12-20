// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { FilePick } from "./index.js";

const P = { thing: "p", component: "pick" };

function setup(chosen: File | undefined, props: Record<string, unknown> = {}) {
  const input = new EventTarget() as EventTarget & { type: string; accept: string; files: File[]; click: () => void };
  input.files = chosen ? [chosen] : [];
  input.click = () => input.dispatchEvent(new Event(chosen ? "change" : "cancel"));
  const document = { createElement: () => input };
  const t = createTestProgram([{ id: "p", components: [{ key: "pick", type: FilePick, props: { document, ...props } }] }]);
  return { t, input };
}

test("pick opens the chooser and answers the file as a data URL", async () => {
  const { t, input } = setup(new File([new Uint8Array([137, 80, 78, 71])], "dot.png", { type: "image/png" }));
  await t.request(P, "pick", { accept: "image/*", reply: t.replyTo("got") });
  assert.equal(input.accept, "image/*");
  assert.deepEqual(t.payloads("got"), [{ name: "dot.png", type: "image/png", size: 4, data: "data:image/png;base64,iVBORw==" }]);
});

test("read answers text; cancelling and oversize files answer accordingly", async () => {
  const { t } = setup(undefined, { maxBytes: 6 });
  await t.request(P, "read", { file: new File(["한글"], "a.txt", { type: "text/plain" }), as: "text", reply: t.replyTo("text") });
  assert.equal(t.payloads("text")[0]?.data, "한글");
  await t.request(P, "pick", { reply: t.replyTo("none") });
  assert.deepEqual(t.payloads("none"), [{ cancelled: true }]);
  await t.request(P, "read", { file: new File(["1234567"], "big.txt"), reply: t.replyTo("big") });
  assert.match(String(t.payloads("big")[0]?.error), /larger than/);
});
