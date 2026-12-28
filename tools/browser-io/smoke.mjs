// SPDX-License-Identifier: Apache-2.0
// Smoke test, in real browsers over http, of what only a browser can show: large files written to the site's
// private file system in place and kept across a reload, a download that is cut off and goes on, a damaged file,
// a full disk, the user's own files, the captured pointer, and streamed sound.
//   node tools/browser-io/smoke.mjs [chromium] [firefox] [webkit]     (default: chromium)
// Needs Playwright with those browsers installed (it is not a dependency of this repo).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let playwright;
try {
  playwright = createRequire(import.meta.url)("playwright");
} catch {
  console.error("Playwright is not installed; skipping the browser smoke test.");
  process.exit(0);
}

const here = dirname(fileURLToPath(import.meta.url));
const MB = 1024 * 1024;
const bundle = await build({ entryPoints: [join(here, "page.ts")], bundle: true, format: "iife", platform: "browser", target: "es2022", write: false });
const html = `<!doctype html><meta charset="utf-8"><title>io</title><button id="import">import</button><canvas id="game" width="300" height="200"></canvas><script>${bundle.outputFiles[0].text.replace(/<\/(script)/gi, "<\\/$1")}</script>`;

const data = Buffer.alloc(9 * MB + 123, 0);
for (let i = 0; i < data.length; i += 4) data.writeUInt32LE((Math.imul(i, 2654435761) ^ (i >>> 7)) >>> 0, Math.min(i, data.length - 4));
const hash = `sha256-${createHash("sha256").update(data).digest("hex")}`;

/** Serves the page and the data; `cutAfter` ranges it hangs up in the middle of an answer, once. */
const state = { ranges: [], cutAfter: Number.POSITIVE_INFINITY };
const server = createServer((req, res) => {
  if (!req.url.startsWith("/data")) return res.writeHead(200, { "content-type": "text/html" }).end(html);
  const [, a, b] = /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? "") ?? [];
  const [from, to] = [Number(a), Math.min(Number(b), data.length - 1)];
  state.ranges.push(from);
  res.writeHead(206, { "content-range": `bytes ${from}-${to}/${data.length}`, "content-length": to - from + 1 });
  if (state.ranges.length > state.cutAfter) {
    state.cutAfter = Number.POSITIVE_INFINITY;
    res.write(data.subarray(from, from + 1000), () => res.destroy());
  } else res.end(data.subarray(from, to + 1));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const manifest = (h = hash) => ({ version: "1", baseURL: url, assets: [{ id: "big.pak", url: "data/big.pak", size: data.length, hash: h }] });

async function run(name) {
  // A context with a folder on disk, as in a normal window: Playwright's usual contexts are private windows, and
  // WebKit gives those no private file system at all.
  const profile = await mkdtemp(join(tmpdir(), "browser-io-"));
  const context = await playwright[name].launchPersistentContext(profile, name === "chromium" ? { args: ["--autoplay-policy=no-user-gesture-required"] } : {});
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const ask = (component, action, payload) => page.evaluate(([c, a, p]) => window.ask(c, a, p), [component, action, payload ?? {}]);
  const note = (text) => console.log(`  ${name}: ${text}`);
  state.ranges = [];
  await page.goto(url);

  // 96 MB in pieces of 4 MB: written in place, so late pieces cost no more than early ones.
  const times = await page.evaluate(async () => {
    const piece = window.noise(4 * 1024 * 1024, 7);
    const took = [];
    for (let i = 0; i < 24; i++) {
      const t = performance.now();
      const { error } = await window.ask("storage", "writeBytes", { key: "large", bytes: piece, append: i > 0 });
      if (error) throw new Error(error);
      took.push(performance.now() - t);
    }
    return took;
  });
  const mean = (list) => list.reduce((n, t) => n + t, 0) / list.length;
  note(`96 MB in place: first pieces ${mean(times.slice(1, 7)).toFixed(0)} ms each, last ${mean(times.slice(-6)).toFixed(0)} ms`);
  assert.deepEqual(await ask("storage", "stat", { keys: ["large"] }), { entries: [{ key: "large", size: 96 * MB }] });
  await ask("storage", "remove", { key: "large" });

  // A download the server cuts off, then a reload, then the rest of it.
  state.cutAfter = 4;
  await ask("assets", "load", { manifest: manifest() });
  const cut = await ask("assets", "download");
  assert.equal(cut.reason, "network", JSON.stringify(cut));
  const [{ stored }] = (await ask("assets", "downloads")).assets;
  assert.ok(stored > 0 && stored < data.length && stored % MB === 0, `stored ${stored}`);
  await page.reload();
  state.ranges = [];
  await ask("assets", "load", { manifest: manifest() });
  assert.deepEqual(await ask("assets", "download"), { downloaded: ["big.pak"], skipped: [] });
  assert.equal(state.ranges[0], stored, "it went on where it stopped");
  await page.reload();
  state.ranges = [];
  await ask("assets", "load", { manifest: manifest() });
  assert.equal(await page.evaluate(() => window.savedHash("big.pak")), hash.slice(7));
  assert.deepEqual([await ask("assets", "download"), state.ranges], [{ downloaded: [], skipped: ["big.pak"] }, []]);
  note(`cut off at ${stored} bytes, went on from there, kept across a reload, not fetched again`);

  // A copy damaged on disk, and a file that is not what the manifest says.
  await page.evaluate(async () => window.ask("storage", "writeBytes", { key: "asset.big_2epak", bytes: new Uint8Array([1]), append: true }));
  assert.deepEqual(await ask("assets", "verify"), { intact: [], damaged: ["big.pak"] });
  await ask("assets", "load", { manifest: manifest(`sha256-${"0".repeat(64)}`) });
  assert.equal((await ask("assets", "download")).reason, "damaged");
  assert.deepEqual(await ask("assets", "saved"), { assets: [] });

  // The user's own file, chosen in the browser's file chooser.
  await ask("assets", "load", { manifest: manifest() });
  const chooser = page.waitForEvent("filechooser");
  await page.click("#import");
  await (await chooser).setFiles([{ name: "BIG.PAK", mimeType: "application/octet-stream", buffer: data }, { name: "own map.pak", mimeType: "", buffer: Buffer.from("mine") }]);
  await page.waitForFunction(() => window.imported);
  assert.deepEqual(await page.evaluate(() => window.imported), { imported: ["big.pak", "own map.pak"], skipped: [], unlisted: [], rejected: [] });
  assert.equal(await page.evaluate(() => window.savedHash("big.pak")), hash.slice(7));
  note("damaged copies are found; the user's own files are saved");

  // A full disk. Only Chromium lets a test set the quota.
  if (name === "chromium") {
    await ask("assets", "removeDownloads", { all: true });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: url.slice(0, -1), quotaSize: 5 * MB });
    assert.equal((await ask("assets", "download")).reason, "space");
    const full = await page.evaluate(() => window.ask("storage", "writeBytes", { key: "large", bytes: window.noise(8 * 1024 * 1024, 3) }));
    assert.equal(full.full, true, JSON.stringify(full));
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: url.slice(0, -1) });
    note(`full disk: ${full.error}`);
  }

  // The pointer, keys and buttons.
  await page.click("#game");
  await page.waitForFunction(() => window.heard.some((h) => h.action === "onCapture"));
  const captured = await page.evaluate(() => window.heard.find((h) => h.action === "onCapture").payload);
  if (captured.captured) {
    await page.keyboard.press("KeyW");
    await page.mouse.move(120, 90);
    await page.mouse.move(150, 95);
    await page.waitForFunction(() => window.heard.some((h) => h.action === "onMove"));
    const keys = await page.evaluate(() => window.heard.filter((h) => h.action === "onKey").map((h) => [h.payload.code, h.payload.down]));
    assert.deepEqual(keys, [["KeyW", true], ["KeyW", false]]);
    await ask("storage", "list");
    await page.evaluate(() => document.exitPointerLock());
    await page.waitForFunction(() => window.heard.filter((h) => h.action === "onCapture").at(-1).payload.captured === false);
    note("pointer locked, keys and movement arrive, and the end of the lock is noticed");
  } else {
    assert.notEqual(name, "chromium", captured.error);
    note(`NOT CHECKED: this browser gives no pointer lock to a test (${captured.error})`);
  }

  // Sound: a machine without a sound device may not run the audio clock at all.
  const tone = await page.evaluate(() => window.playTone(1500));
  if (tone.played > 0) {
    assert.ok(tone.played > tone.sampleRate * 0.5, JSON.stringify(tone));
    note(`streamed sound: ${JSON.stringify(tone)}`);
  } else {
    assert.notEqual(name, "chromium", JSON.stringify(tone));
    note(`NOT CHECKED: no sound output here (${JSON.stringify(tone)})`);
  }

  assert.deepEqual([problems, await page.evaluate(() => window.errors)], [[], []]);
  await context.close();
  await rm(profile, { recursive: true, force: true });
  console.log(`ok ${name}`);
}

const names = process.argv.slice(2);
let failed = false;
for (const name of names.length ? names : ["chromium"]) {
  try {
    // A browser that never answers must not hold the test up; the last line it printed says how far it came.
    await Promise.race([run(name), new Promise((_, reject) => setTimeout(() => reject(new Error("no answer for 3 minutes")), 180_000))]);
  } catch (error) {
    failed = true;
    console.error(`not ok ${name}\n`, error);
  }
}
server.close();
process.exit(failed ? 1 : 0);
