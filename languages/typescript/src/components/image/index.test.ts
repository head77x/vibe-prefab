// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { ImageList } from "../image-list/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { Image } from "./index.js";
import { AssetLibrary } from "../asset-library/index.js";

test("image: shows a picture fitted as asked, from a source or an image list", async () => {
  const h = controlHarness(UiMemory, [
    { id: "images", components: [{ key: "images", type: ImageList, props: { images: { logo: "data:image/svg+xml,<svg/>" } } }] },
    { id: "a", components: [{ key: "image", type: Image, props: { src: "a.png", stretch: "fill", alt: "A" } }] },
    { id: "b", components: [{ key: "image", type: Image, props: { images: { thing: "images", component: "images" }, imageName: "logo" } }] },
  ]);
  await h.t.program.whenIdle();
  const a = (await h.inspect("a"))?.nodes[0];
  assert.deepEqual([a?.tag, a?.attrs?.src, a?.attrs?.style, a?.attrs?.alt], ["img", "a.png", "object-fit:cover", "A"]);
  assert.equal((await h.inspect("b"))?.nodes[0]?.attrs?.src, "data:image/svg+xml,<svg/>");
  await h.call("a", "image", "load", { src: "b.png" });
  assert.equal((await h.inspect("a"))?.nodes[0]?.attrs?.src, "b.png");
});

test("image: an asset:<id> source shows the URL the asset library answers", async () => {
  const h = controlHarness(UiMemory, [
    { id: "assets", components: [{ key: "assets", type: AssetLibrary, props: { manifest: { version: "1", baseURL: "https://cdn.example.test/game/", assets: [{ id: "logo", url: "ui/logo.png" }] } } }] },
    { id: "a", components: [{ key: "image", type: Image, props: { src: "asset:logo" } }] },
  ]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("a"))?.nodes[0]?.attrs?.src, "https://cdn.example.test/game/ui/logo.png");
});
