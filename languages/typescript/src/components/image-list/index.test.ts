// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { ImageList } from "./index.js";

test("image-list: add, get, list, remove", async () => {
  const t = createTestProgram([{ id: "images", components: [{ key: "images", type: ImageList, props: { images: { save: "💾" } } }] }]);
  const IMAGES = { thing: "images", component: "images" };
  await t.request(IMAGES, "add", { name: "open", src: "open.png" });
  await t.request(IMAGES, "get", { name: "open", reply: t.replyTo("got") });
  await t.request(IMAGES, "list", { reply: t.replyTo("names") });
  await t.request(IMAGES, "remove", { name: "save" });
  await t.request(IMAGES, "get", { name: "save", reply: t.replyTo("gone") });
  assert.deepEqual(t.payloads("got"), [{ name: "open", src: "open.png" }]);
  assert.deepEqual(t.payloads("names"), [{ names: ["save", "open"] }]);
  assert.match(String(t.payloads("gone")[0]?.error), /no image/);
});
