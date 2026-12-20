// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { Image } from "../image/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { DeviceCamera } from "./index.js";

test("device-camera: shows the camera, takes photos into an image, and turns off", async () => {
  const h = controlHarness(UiMemory, [
    { id: "cam", components: [{ key: "camera", type: DeviceCamera, props: { facing: "environment", image: { thing: "photo", component: "image" }, onOpen: PROBE_HANDLER, onCapture: PROBE_HANDLER, onError: PROBE_HANDLER } }] },
    { id: "photo", components: [{ key: "image", type: Image }] },
  ]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("cam"))?.nodes[0]?.tag, "video");
  await h.call("cam", "camera", "capture", { reply: h.t.replyTo("early") });
  assert.equal(h.handled("early")[0]?.error, "no picture yet");
  await h.call("cam", "camera", "open");
  assert.equal(h.handled("onOpen").length, 1);
  const el = (await h.inspect("cam")) as unknown as { media: { camera: string } };
  assert.equal(el.media.camera, "environment");
  await h.call("cam", "camera", "capture", { reply: h.t.replyTo("shot") });
  assert.match(String(h.handled("shot")[0]?.src), /^data:image\/png/);
  assert.equal(h.handled("onCapture").length, 1);
  assert.match(String((await h.inspect("photo"))?.nodes[0]?.attrs?.src), /^data:image\/png/);
  await h.call("cam", "camera", "close");
  assert.equal(((await h.inspect("cam")) as unknown as { media: { camera: string | null } }).media.camera, null);
});
