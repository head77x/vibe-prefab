// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { MediaPlayer } from "./index.js";
import { AssetLibrary } from "../asset-library/index.js";

test("media-player: plays, pauses, seeks, sets volume, and reports events", async () => {
  const h = controlHarness(UiMemory, [{ id: "player", components: [{ key: "media", type: MediaPlayer, props: { src: "song.mp3", kind: "audio", loop: true, volume: 0.5, onPlay: PROBE_HANDLER, onEnded: PROBE_HANDLER, onTimeUpdate: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  const el = await h.inspect("player");
  assert.deepEqual([el?.nodes[0]?.tag, el?.nodes[0]?.attrs?.src, el?.nodes[0]?.attrs?.loop], ["audio", "song.mp3", ""]);
  const media = async () => ((await h.inspect("player")) as unknown as { media: { playing: boolean; time: number; volume: number; muted: boolean } }).media;
  assert.equal((await media()).volume, 0.5);
  await h.call("player", "media", "play");
  await h.call("player", "media", "seek", { time: 12 });
  assert.deepEqual([(await media()).playing, (await media()).time], [true, 12]);
  await h.call("player", "media", "stop");
  assert.deepEqual([(await media()).playing, (await media()).time], [false, 0]);
  await h.call("player", "media", "setVolume", { muted: true });
  assert.equal((await media()).muted, true);
  await h.call("player", "media", "getState", { reply: h.t.replyTo("state") });
  assert.equal(h.handled("state")[0]?.paused, true);
  await h.dispatch("player", "play", { time: 0 });
  await h.dispatch("player", "timeupdate", { time: 3, duration: 60 });
  await h.dispatch("player", "ended");
  assert.deepEqual(h.handled("onPlay"), [{ sender: "player", time: 0 }]);
  assert.deepEqual(h.handled("onTimeUpdate"), [{ sender: "player", time: 3, duration: 60 }]);
  assert.equal(h.handled("onEnded").length, 1);
  await h.call("player", "media", "load", { src: "clip.mp4", kind: "video" });
  assert.equal((await h.inspect("player"))?.nodes[0]?.tag, "video");
});

test("media-player: an asset:<id> file plays from the URL the asset library answers", async () => {
  const h = controlHarness(UiMemory, [
    { id: "assets", components: [{ key: "assets", type: AssetLibrary, props: { manifest: { version: "1", baseURL: "https://cdn.example.test/game/", assets: [{ id: "intro", url: "video/intro.mp4" }] } } }] },
    { id: "player", components: [{ key: "media", type: MediaPlayer, props: { src: "asset:intro" } }] },
  ]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("player"))?.nodes[0]?.attrs?.src, "https://cdn.example.test/game/video/intro.mp4");
});
