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

test("pickFiles answers several files unread, and a folder's files that match", async () => {
  const big = new File(["1234567"], "pak0.pk3");
  const inFolder = (name: string, path: string) => Object.defineProperty(new File(["x"], name), "webkitRelativePath", { value: path });
  const { t, input } = setup(big, { maxBytes: 6 });
  await t.request(P, "pickFiles", { accept: ".pk3", reply: t.replyTo("files") });
  assert.deepEqual([input.accept, (input as unknown as HTMLInputElement).multiple], [".pk3", true]);
  assert.deepEqual(t.payloads("files")[0], { files: [{ name: "pak0.pk3", path: "pak0.pk3", type: "", size: 7, file: big }] });
  input.files = [inFolder("PAK0.PK3", "game/etmain/PAK0.PK3"), inFolder("readme.txt", "game/readme.txt")];
  await t.request(P, "pickFiles", { accept: ".pk3", folder: true, reply: t.replyTo("folder") });
  assert.equal((input as unknown as HTMLInputElement).webkitdirectory, true);
  assert.deepEqual((t.payloads("folder")[0]?.files as { path: string }[]).map((f) => f.path), ["game/etmain/PAK0.PK3"]);
});
