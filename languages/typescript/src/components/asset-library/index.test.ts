// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Component, type ComponentClass, type Reply } from "../../framework/component.js";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { HttpMemory } from "../http-memory/index.js";
import { StorageMemory } from "../storage-memory/index.js";
import { type AssetEntry, AssetLibrary, type AssetManifest, assetId, assetStorageKey, manifestError } from "./index.js";

const MANIFEST: AssetManifest = {
  version: "3",
  baseURL: "assets/",
  assets: [
    { id: "hero", url: "textures/hero.png", size: 2048, hash: `sha256-${"ab".repeat(32)}`, type: "image/png" },
    { id: "theme", url: "https://cdn.example.test/music/theme.ogg" },
  ],
};

const setup = (props: Record<string, unknown>, routes: unknown[] = [{ path: "/game/assets.json", body: MANIFEST }]) =>
  createTestProgram([
    {
      id: "game",
      components: [
        { key: "http", type: HttpMemory, props: { routes } },
        { key: "assets", type: AssetLibrary, props: { onReady: PROBE, onError: PROBE, ...props } },
      ],
    },
  ]);
const ASSETS = { thing: "game", component: "assets" };

test("asset-library: helpers", () => {
  assert.equal(assetId("asset:hero"), "hero");
  assert.equal(assetId("asset:"), undefined);
  assert.equal(assetId("https://x.test/a.png"), undefined);
  assert.equal(assetId(7), undefined);
  assert.equal(manifestError(MANIFEST), undefined);
  assert.match(String(manifestError({ version: "1", assets: [{ id: "a", url: "a" }, { id: "a", url: "b" }] })), /twice/);
  assert.match(String(manifestError({ assets: [] })), /version/);
  assert.match(String(manifestError({ version: "1", assets: [{ id: "a" }] })), /url/);
});

test("asset-library: loads the manifest at start and resolves asset references against it", async () => {
  const t = setup({ manifestURL: "https://games.example.test/game/assets.json" });
  // Asked before the manifest has arrived: the answer waits for it.
  await t.request(ASSETS, "resolve", { refs: ["asset:hero", "asset:theme", "data:image/png;base64,AA", "asset:nope"], reply: t.replyTo("urls") });
  assert.deepEqual(t.payloads("urls")[0], {
    urls: {
      "asset:hero": "https://games.example.test/game/assets/textures/hero.png",
      "asset:theme": "https://cdn.example.test/music/theme.ogg",
      "data:image/png;base64,AA": "data:image/png;base64,AA",
    },
    missing: ["nope"],
  });
  assert.deepEqual(t.payloads("onReady")[0], { sender: "game", version: "3", count: 2 });
  await t.request(ASSETS, "list", { reply: t.replyTo("list") });
  assert.equal((t.payloads("list")[0]?.assets as { url: string }[])[0]?.url, "https://games.example.test/game/assets/textures/hero.png");
  assert.deepEqual(t.errors, []);
});

test("asset-library: an inline manifest, and load replaces it", async () => {
  const t = setup({ manifest: { version: "1", assets: [{ id: "logo", url: "https://x.test/logo.svg" }] } });
  await t.request(ASSETS, "resolve", { refs: ["asset:logo"], reply: t.replyTo("a") });
  assert.deepEqual(t.payloads("a")[0], { urls: { "asset:logo": "https://x.test/logo.svg" }, missing: [] });
  await t.request(ASSETS, "load", { url: "https://games.example.test/game/assets.json", reply: t.replyTo("loaded") });
  assert.deepEqual(t.payloads("loaded")[0], { version: "3", count: 2 });
  await t.request(ASSETS, "resolve", { refs: ["asset:logo", "asset:hero"], reply: t.replyTo("b") });
  assert.deepEqual(t.payloads("b")[0]?.missing, ["logo"]);
});

test("asset-library: failures answer { error } and fire onError", async () => {
  const t = setup({ manifestURL: "https://games.example.test/missing.json" });
  await t.request(ASSETS, "resolve", { refs: ["asset:hero", "https://x.test/plain.png"], reply: t.replyTo("r") });
  assert.match(String(t.payloads("r")[0]?.error), /HTTP 404/);
  assert.match(String(t.payloads("onError")[0]?.error), /HTTP 404/);
  // Ordinary URLs still pass through without a manifest.
  await t.request(ASSETS, "resolve", { refs: ["https://x.test/plain.png"], reply: t.replyTo("plain") });
  assert.deepEqual(t.payloads("plain")[0], { urls: { "https://x.test/plain.png": "https://x.test/plain.png" }, missing: [] });
  await t.request(ASSETS, "load", { manifest: { version: "", assets: [] }, reply: t.replyTo("bad") });
  assert.match(String(t.payloads("bad")[0]?.error), /version/);
  await t.request(ASSETS, "load", { reply: t.replyTo("none") });
  assert.match(String(t.payloads("none")[0]?.error), /url or a manifest/);
});

test("asset-library: a manifest that is not JSON", async () => {
  const t = setup({ manifestURL: "https://games.example.test/game/broken.json" }, [{ path: "/game/broken.json", body: "<html>" }]);
  await t.request(ASSETS, "list", { reply: t.replyTo("l") });
  assert.match(String(t.payloads("l")[0]?.error), /not JSON/);
});

// ---- download ----

const fileBytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + seed) & 255);
const sha = (b: Uint8Array) => `sha256-${createHash("sha256").update(b).digest("hex")}`;
const PAK = fileBytes(23, 1);
const MAP = fileBytes(10, 2);
const CDN = "https://cdn.example.test";
const downloadManifest = (hashOf: Uint8Array = PAK): AssetManifest => ({
  version: "7",
  baseURL: `${CDN}/v7/`,
  assets: [
    { id: "levels/pak 1", url: "pak1.bin", size: PAK.length, hash: sha(hashOf) },
    { id: "map", url: "map.bin", size: MAP.length },
  ],
});
const ROUTES = [
  { path: "/v7/pak1.bin", body: PAK },
  { path: "/v7/map.bin", body: MAP },
];

/** Storage in memory that reports a fixed amount of free space. */
class TinyStorage extends StorageMemory {
  room = 0;
  space({ reply }: { reply?: Reply }): void {
    this.reply(reply, { available: this.room, persisted: true });
  }
}

/** Answers every request it is handed with the whole file, ignoring ranges (as some servers do). */
class NoRangeServer extends Component {
  http = { thing: "net", component: "http" };
  onRequest({ id, path }: { id: string; path: string }): void {
    this.send(this.http, "respond", { id, body: path.endsWith("pak1.bin") ? PAK : MAP });
  }
}

const downloadSetup = (props: Record<string, unknown> = {}, extra: { storage?: unknown; http?: Record<string, unknown> } = {}) => {
  const t = createTestProgram([
    { id: "net", components: [{ key: "http", type: HttpMemory, props: extra.http ?? { routes: ROUTES } }] },
    { id: "disk", components: [{ key: "storage", type: (extra.storage ?? StorageMemory) as typeof StorageMemory }] },
    { id: "server", components: [{ key: "server", type: NoRangeServer }] },
    {
      id: "game",
      components: [{ key: "assets", type: AssetLibrary, props: { manifest: downloadManifest(), http: { thing: "net", component: "http" }, storage: { thing: "disk", component: "storage" }, chunkSize: 8, onProgress: PROBE, onDownloaded: PROBE, ...props } }],
    },
  ]);
  const A = { thing: "game", component: "assets" };
  const ask = async (action: string, payload: Record<string, unknown> = {}) => {
    const name = `${action}${t.received.length}`;
    await t.request(A, action, { ...payload, reply: t.replyTo(name) });
    return t.payloads(name)[0] as Record<string, unknown>;
  };
  const stored = async (id: string) => {
    await t.request({ thing: "disk", component: "storage" }, "readBytes", { key: assetStorageKey(id), reply: t.replyTo("bytes") });
    return [...((t.payloads("bytes").at(-1)?.bytes as Uint8Array | undefined) ?? [])];
  };
  const requests = async () => {
    await t.request({ thing: "net", component: "http" }, "getRequests", { reply: t.replyTo("reqs") });
    return (t.payloads("reqs").at(-1)?.requests as { url: string }[]).length;
  };
  return { t, A, ask, stored, requests };
};

test("asset-library: storage keys are safe for any id", () => {
  assert.equal(assetStorageKey("levels/pak 1"), "asset.levels_2fpak_201");
  assert.equal(assetStorageKey("한"), "asset._ed_95_9c");
  assert.equal(assetStorageKey("a_b.c"), "asset.a_5fb_2ec");
});

test("asset-library: download saves every asset in ranges, reports progress, and checks the SHA-256", async () => {
  const { t, ask, stored } = downloadSetup();
  assert.deepEqual(await ask("download"), { downloaded: ["levels/pak 1", "map"], skipped: [] });
  assert.deepEqual(await stored("levels/pak 1"), [...PAK]);
  assert.deepEqual(await stored("map"), [...MAP]);
  const progress = t.payloads("onProgress");
  assert.equal(progress.length, 3 + 2, "23 bytes in pieces of 8, then 10 bytes in pieces of 8");
  assert.deepEqual(progress[0], { sender: "game", id: "levels/pak 1", loaded: 8, total: 23, done: 8, need: 33 });
  assert.deepEqual(progress.at(-1), { sender: "game", id: "map", loaded: 10, total: 10, done: 33, need: 33 });
  assert.deepEqual(t.payloads("onDownloaded")[0], { sender: "game", downloaded: ["levels/pak 1", "map"], skipped: [] });
  assert.deepEqual((await ask("downloads")).assets, [
    { id: "levels/pak 1", size: 23, stored: 23, complete: true },
    { id: "map", size: 10, stored: 10, complete: true },
  ]);
  assert.deepEqual(t.errors, []);
});

test("asset-library: a second download skips what is saved and unchanged", async () => {
  const { ask, requests } = downloadSetup();
  await ask("download");
  const before = await requests();
  assert.deepEqual(await ask("download"), { downloaded: [], skipped: ["levels/pak 1", "map"] });
  assert.equal(await requests(), before, "nothing fetched again");
});

test("asset-library: a cancelled download resumes where it stopped", async () => {
  // onProgress cancels; the cancel lands while the next piece is in flight, so each run saves two pieces.
  const { ask, stored, requests } = downloadSetup({ onProgress: { thing: "game", component: "assets", action: "cancel" } });
  assert.deepEqual(await ask("download", { ids: ["levels/pak 1"] }), { downloaded: [], skipped: [], error: "cancelled", reason: "cancelled" });
  assert.deepEqual((await ask("downloads", { ids: ["levels/pak 1"] })).assets, [{ id: "levels/pak 1", size: 23, stored: 16, complete: false }]);
  const fetched = await requests();
  assert.deepEqual(await ask("download", { ids: ["levels/pak 1"] }), { downloaded: ["levels/pak 1"], skipped: [] });
  assert.equal(await requests(), fetched + 1, "only the missing piece, from byte 16");
  assert.deepEqual(await stored("levels/pak 1"), [...PAK]);
  assert.deepEqual((await ask("downloads", { ids: ["levels/pak 1"] })).assets, [{ id: "levels/pak 1", size: 23, stored: 23, complete: true }]);
});

test("asset-library: a file whose SHA-256 does not match is removed and the download fails", async () => {
  const { ask, stored } = downloadSetup({ manifest: downloadManifest(MAP) });
  const answer = await ask("download");
  assert.match(String(answer.error), /SHA-256 does not match/);
  assert.deepEqual(answer.downloaded, []);
  assert.deepEqual(await stored("levels/pak 1"), []);
  assert.deepEqual((await ask("downloads", { ids: ["levels/pak 1"] })).assets, [{ id: "levels/pak 1", size: 23, stored: 0, complete: false }]);
});

test("asset-library: it checks for room first, and works with servers that ignore ranges", async () => {
  const tight = downloadSetup({}, { storage: TinyStorage });
  assert.match(String((await tight.ask("download")).error), /not enough space: the download needs 33 bytes and the storage has 0/);
  const plain = downloadSetup({}, { http: { onRequest: { thing: "server", component: "server" } } });
  assert.deepEqual(await plain.ask("download"), { downloaded: ["levels/pak 1", "map"], skipped: [] });
  assert.deepEqual(await plain.stored("levels/pak 1"), [...PAK]);
});

test("asset-library: download needs storage and known ids", async () => {
  const { ask } = downloadSetup({ storage: null });
  assert.match(String((await ask("download")).error), /needs a storage component/);
  const other = downloadSetup();
  assert.match(String((await other.ask("download", { ids: ["nope"] })).error), /not in the manifest: nope/);
});

// ---- local copies ----

/** The bytes behind a blob: URL made in this process. */
const blobBytes = async (url: unknown) => {
  const blob = resolveObjectURL(String(url));
  assert.ok(blob, `${String(url)} is a live blob: URL`);
  return [...new Uint8Array(await blob.arrayBuffer())];
};

test("asset-library: after a download, assets resolve to blob: URLs of the local copies", async () => {
  const { ask } = downloadSetup();
  const before = await ask("resolve", { refs: ["asset:map"] });
  assert.equal((before.urls as Record<string, string>)["asset:map"], `${CDN}/v7/map.bin`, "remote until downloaded");
  await ask("download");
  const after = await ask("resolve", { refs: ["asset:levels/pak 1", "asset:map", "https://x.test/plain.png"] });
  const urls = after.urls as Record<string, string>;
  assert.match(urls["asset:map"] as string, /^blob:/);
  assert.deepEqual(await blobBytes(urls["asset:map"]), [...MAP]);
  assert.deepEqual(await blobBytes(urls["asset:levels/pak 1"]), [...PAK]);
  assert.equal(urls["https://x.test/plain.png"], "https://x.test/plain.png");
  const again = await ask("resolve", { refs: ["asset:map"] });
  assert.equal((again.urls as Record<string, string>)["asset:map"], urls["asset:map"], "the same blob: URL is reused");
});

test("asset-library: unfinished copies, useLocalCopies false, and changed entries use the remote URL", async () => {
  const { ask } = downloadSetup({ onProgress: { thing: "game", component: "assets", action: "cancel" } });
  await ask("download", { ids: ["levels/pak 1"] });
  assert.equal(((await ask("resolve", { refs: ["asset:levels/pak 1"] })).urls as Record<string, string>)["asset:levels/pak 1"], `${CDN}/v7/pak1.bin`, "a partial copy is not used");

  const full = downloadSetup({ useLocalCopies: false });
  await full.ask("download");
  assert.equal(((await full.ask("resolve", { refs: ["asset:map"] })).urls as Record<string, string>)["asset:map"], `${CDN}/v7/map.bin`);

  const v8 = downloadSetup();
  await v8.ask("download");
  const old = ((await v8.ask("resolve", { refs: ["asset:map"] })).urls as Record<string, string>)["asset:map"];
  const next = downloadManifest();
  (next.assets[1] as AssetEntry).size = 11;
  await v8.ask("load", { manifest: { ...next, version: "8" } });
  const urls = (await v8.ask("resolve", { refs: ["asset:map", "asset:levels/pak 1"] })).urls as Record<string, string>;
  assert.equal(urls["asset:map"], `${CDN}/v7/map.bin`, "the map entry changed, so its old copy is not used");
  assert.match(urls["asset:levels/pak 1"] as string, /^blob:/, "the unchanged file still comes from disk");
  assert.equal(resolveObjectURL(String(old)), undefined, "the old blob: URL was released");
});

test("asset-library: removeDownloads removes stale copies by default, or some ids, or all", async () => {
  const { t, ask } = downloadSetup();
  await ask("download");
  const next = downloadManifest();
  (next.assets[1] as AssetEntry).size = 11;
  await ask("load", { manifest: { ...next, version: "8" } });
  assert.deepEqual(await ask("removeDownloads"), { removed: 1 }, "only the map copy is stale");
  assert.deepEqual((await ask("downloads")).assets, [
    { id: "levels/pak 1", size: 23, stored: 23, complete: true },
    { id: "map", size: 11, stored: 0, complete: false },
  ]);
  assert.deepEqual(await ask("removeDownloads", { all: true }), { removed: 1 });
  await t.request({ thing: "disk", component: "storage" }, "list", { prefix: "asset.", reply: t.replyTo("keys") });
  assert.deepEqual(t.payloads("keys").at(-1), { keys: [] });
  assert.equal(((await ask("resolve", { refs: ["asset:levels/pak 1"] })).urls as Record<string, string>)["asset:levels/pak 1"], `${CDN}/v7/pak1.bin`);
});

test("asset-library: without a network, the manifest saved by the last download is used and assets come from disk", async () => {
  const storage = { thing: "disk", component: "storage" };
  const t = createTestProgram([
    { id: "net", components: [{ key: "http", type: HttpMemory, props: { routes: [...ROUTES, { path: "/v7/assets.json", body: downloadManifest() }] } }] },
    { id: "down", components: [{ key: "http", type: HttpMemory, props: { routes: [] } }] },
    { id: "disk", components: [{ key: "storage", type: StorageMemory }] },
    { id: "online", components: [{ key: "assets", type: AssetLibrary, props: { manifestURL: `${CDN}/v7/assets.json`, http: { thing: "net", component: "http" }, storage } }] },
  ]);
  await t.request({ thing: "online", component: "assets" }, "download", { reply: t.replyTo("downloaded") });
  assert.deepEqual(t.payloads("downloaded")[0], { downloaded: ["levels/pak 1", "map"], skipped: [] });
  // A second page on the same storage whose manifest URL cannot be reached (404 here; offline in a browser).
  t.program.addThing({ id: "offline", components: [{ key: "assets", type: AssetLibrary, props: { manifestURL: `${CDN}/v7/assets.json`, http: { thing: "down", component: "http" }, storage, onReady: PROBE } }] });
  await t.request({ thing: "offline", component: "assets" }, "resolve", { refs: ["asset:map"], reply: t.replyTo("urls") });
  assert.deepEqual(t.payloads("onReady")[0], { sender: "offline", version: "7", count: 2, stored: true });
  assert.deepEqual(await blobBytes((t.payloads("urls")[0]?.urls as Record<string, string>)["asset:map"]), [...MAP]);
});

// ---- The user's own files, and what is saved ----

const noise = (n: number, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 17 + (i >> 5)) & 255);
const named = (name: string, bytes: Uint8Array) => ({ name, file: new Blob([bytes as Uint8Array<ArrayBuffer>]) });

const pak = noise(10_000);
const PAKS: AssetManifest = { version: "1", baseURL: "https://data.example.test/etc/", assets: [{ id: "pak0.pk3", url: "v1/pak0.pk3", size: pak.length, hash: sha(pak) }] };

function importSetup(props: Record<string, unknown> = {}, storage: Record<string, unknown> = {}, type: ComponentClass = StorageMemory) {
  const t = createTestProgram([
    {
      id: "game",
      components: [
        { key: "http", type: HttpMemory, props: { routes: [] } },
        { key: "storage", type, props: storage },
        { key: "assets", type: AssetLibrary, props: { manifest: PAKS, storage: { component: "storage" }, chunkSize: 4096, onProgress: PROBE, ...props } },
      ],
    },
  ]);
  const ask = async (action: string, payload: Record<string, unknown> = {}, component = "assets") => {
    const n = t.payloads("answer").length;
    await t.request({ thing: "game", component }, action, { ...payload, reply: t.replyTo("answer") });
    return t.payloads("answer")[n] as Record<string, unknown>;
  };
  return { t, ask };
}

test("asset-library: importFiles saves the user's own copy of a listed asset, whatever the case of its name", async () => {
  const { t, ask } = importSetup();
  const none = { imported: [], skipped: [], unlisted: [], rejected: [] };
  assert.deepEqual(await ask("importFiles", { files: [named("PAK0.PK3", pak), named("notes.txt", noise(5))] }), { ...none, imported: ["pak0.pk3"], unlisted: ["notes.txt"] });
  assert.deepEqual(t.payloads("onProgress").map((p) => [p.id, p.loaded, p.total, p.done, p.need]), [["pak0.pk3", 4096, 10_000, 4096, 10_000], ["pak0.pk3", 8192, 10_000, 8192, 10_000], ["pak0.pk3", 10_000, 10_000, 10_000, 10_000]]);
  assert.deepEqual(await ask("saved"), { assets: [{ id: "pak0.pk3", size: 10_000, hash: sha(pak), complete: true, listed: true, imported: false }] });
  assert.deepEqual(await ask("importFiles", { files: [named("pak0.pk3", pak)] }), { ...none, skipped: ["pak0.pk3"] });
  assert.deepEqual(await ask("download"), { downloaded: [], skipped: ["pak0.pk3"] }, "an imported copy is not downloaded again");
  const { blobs, missing } = (await ask("blobs", { ids: ["pak0.pk3", "pak9.pk3"] })) as { blobs: Record<string, Blob>; missing: string[] };
  assert.deepEqual([sha(new Uint8Array(await (blobs["pak0.pk3"] as Blob).arrayBuffer())), missing], [sha(pak), ["pak9.pk3"]]);
  assert.deepEqual(t.errors, []);
});

test("asset-library: a file that differs from the manifest is rejected and does not replace a good copy", async () => {
  const { ask } = importSetup();
  await ask("importFiles", { files: [named("pak0.pk3", pak)] });
  const bad = pak.slice();
  bad[5000] = (bad[5000] as number) ^ 1;
  const answer = await ask("importFiles", { files: [named("pak0.pk3", bad), named("pak0.pk3", pak.subarray(0, 9000))] });
  assert.deepEqual((answer.rejected as { id: string; reason: string }[]).map((r) => [r.id, r.reason]), [["pak0.pk3", "damaged"], ["pak0.pk3", "damaged"]]);
  assert.equal(((await ask("saved")).assets as { complete: boolean }[])[0]?.complete, true);
});

test("asset-library: keepUnlisted saves other files too; they work without a manifest and are not stale", async () => {
  const { ask } = importSetup({ manifest: null });
  const map = noise(5000, 3);
  assert.deepEqual((await ask("importFiles", { files: [named("maps/My map ü.pk3", map)], keepUnlisted: true })).imported, ["My map ü.pk3"]);
  assert.deepEqual(await ask("saved"), { assets: [{ id: "My map ü.pk3", size: 5000, hash: sha(map), complete: true, listed: false, imported: true }] });
  await ask("load", { manifest: PAKS });
  assert.deepEqual(await ask("removeDownloads"), { removed: 0 });
  assert.deepEqual(Object.keys((await ask("blobs")).blobs as object), ["My map ü.pk3"]);
  assert.deepEqual(await ask("removeDownloads", { ids: ["My map ü.pk3"] }), { removed: 1 });
});

test("asset-library: verify removes a copy that was damaged on disk", async () => {
  const { ask } = importSetup();
  await ask("importFiles", { files: [named("pak0.pk3", pak), named("extra.pk3", noise(50))], keepUnlisted: true });
  assert.deepEqual(await ask("verify"), { intact: ["extra.pk3", "pak0.pk3"], damaged: [] });
  await ask("writeBytes", { key: assetStorageKey("pak0.pk3"), bytes: noise(10_000, 9) }, "storage");
  assert.deepEqual(await ask("verify"), { intact: ["extra.pk3"], damaged: ["pak0.pk3"] });
  assert.deepEqual(((await ask("saved")).assets as { id: string }[]).map((a) => a.id), ["extra.pk3"]);
});

/** A store with room for `room` bytes that does not know it in advance. */
class SmallStorage extends StorageMemory {
  room = 6000;
  #used = 0;
  override writeBytes(payload: Parameters<StorageMemory["writeBytes"]>[0]): void {
    if (this.#used + payload.bytes.length > this.room) return this.reply(payload.reply, { error: "The quota has been exceeded.", full: true });
    this.#used += payload.bytes.length;
    super.writeBytes(payload);
  }
}

test("asset-library: an import that runs out of room says so and leaves nothing half done", async () => {
  const { ask } = importSetup({}, {}, SmallStorage);
  const answer = await ask("importFiles", { files: [named("pak0.pk3", pak)] });
  assert.deepEqual([answer.reason, answer.imported], ["space", []]);
  assert.deepEqual(await ask("saved"), { assets: [] });
});

/** A store whose persist waits for a person who does not answer, as in Firefox. */
class AskingStorage extends StorageMemory {
  asked = 0;
  override persist(): void {
    this.asked++;
  }
}

test("asset-library: a browser's open question about keeping data does not hold an import up", async () => {
  const { ask } = importSetup({}, {}, AskingStorage);
  assert.deepEqual((await ask("importFiles", { files: [named("pak0.pk3", pak)] })).imported, ["pak0.pk3"]);
});

/** An http component that fails a number of times before it answers. */
class FlakyHttp extends Component {
  failures = 2;
  request({ reply }: { reply?: Reply }): void {
    if (this.failures-- > 0) return this.reply(reply, this.failures % 2 ? { error: "connection lost" } : { status: 503 });
    this.reply(reply, { status: 200, headers: {}, bytes: pak });
  }
}

test("asset-library: retries asks again after a lost connection, and reasons say why a download stopped", async () => {
  const run = async (props: Record<string, unknown>, failures: number) => {
    const t = createTestProgram([{ id: "game", components: [{ key: "http", type: FlakyHttp, props: { failures } }, { key: "storage", type: StorageMemory }, { key: "assets", type: AssetLibrary, props: { manifest: PAKS, storage: { component: "storage" }, retryDelay: 1, ...props } }] }]);
    await t.request(ASSETS, "download", { reply: t.replyTo("done") });
    return t.payloads("done")[0];
  };
  assert.deepEqual(await run({ retries: 2 }, 2), { downloaded: ["pak0.pk3"], skipped: [] });
  assert.equal((await run({}, 2))?.reason, "network");
  assert.equal((await run({}, 1))?.reason, "server");
});
