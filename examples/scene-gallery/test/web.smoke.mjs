// SPDX-License-Identifier: Apache-2.0
// Smoke test for dist/scene-gallery.html in a real browser, from file://, with every non-file request
// blocked: three.js draws in the view control, the keyboard moves the character, the toolbar cuts between
// scenes and drops bodies. SCENE_SCREENSHOTS=<folder> saves screenshots.
// Needs Playwright with Chromium installed (it is not a dependency of this repo).
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  console.error("Playwright is not installed; skipping the web smoke test.");
  process.exit(0);
}

const here = dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(join(here, "../dist/scene-gallery.html")).href;
const shots = process.env.SCENE_SCREENSHOTS;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const blocked = [];
await page.route("**/*", (route) => {
  const u = route.request().url();
  if (u.startsWith("file:") || u.startsWith("data:") || u.startsWith("blob:")) return route.continue();
  blocked.push(u);
  return route.abort();
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(url);

const el = (id) => page.locator(`[data-ui-id="${id}"]`);
await el("view").locator("canvas").waitFor();
await page.waitForTimeout(1500);

/** Pixels of the view that differ from its background (#14181f). */
const lit = async () => {
  const png = (await page.screenshot({ clip: await el("view").boundingBox() })).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [160, 90];
    const ctx = c.getContext("2d");
    ctx.drawImage(image, 0, 0, c.width, c.height);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - 0x14) + Math.abs(px[i + 1] - 0x18) + Math.abs(px[i + 2] - 0x1f) > 50) n++;
    return n;
  }, png);
};

const before = await lit();
assert.ok(before > 1500, `the 2D scene draws (${before} lit pixels)`);
if (shots) await page.screenshot({ path: join(shots, "scene-2d.png") });

// The keyboard walks the character to the left and picks up the coin.
await page.keyboard.down("ArrowLeft");
await page.waitForTimeout(1200);
await page.keyboard.up("ArrowLeft");
await page.keyboard.press("Space");
await page.waitForFunction(() => /laser hits: (?!nothing)/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));

// Drop bodies, then cut to the 3D scene and drop there too.
await el("toolbar").locator('[data-name="drop"]').click();
await el("toolbar").locator('[data-name="drop"]').click();
await page.waitForFunction(() => /dropped 2/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
await el("toolbar").locator('[data-name="physics3d"]').click();
await el("toolbar").locator('[data-name="drop"]').click();
await page.waitForTimeout(1500);
const lit3d = await lit();
assert.ok(lit3d > 1500, `the 3D scene draws (${lit3d} lit pixels)`);
assert.match(await el("status").textContent(), /3D physics · dropped 3/);
if (shots) await page.screenshot({ path: join(shots, "scene-3d.png") });

// Stage B: the animation scene draws particles, sprites, and lines; the robot runs and jumps.
await el("toolbar").locator('[data-name="animation"]').click();
await el("toolbar").locator('[data-name="walk"]').click();
await el("toolbar").locator('[data-name="walk"]').click();
await el("toolbar").locator('[data-name="jump"]').click();
await page.waitForTimeout(1200);
const litB = await lit();
assert.ok(litB > 2500, `the animation scene draws (${litB} lit pixels)`);
assert.match(await el("status").textContent(), /Animation & effects .* robot running/);
if (shots) await page.screenshot({ path: join(shots, "scene-animation.png") });

// Stage C: the audio scene plays through Web Audio (the clicks above count as the user gesture).
await el("toolbar").locator('[data-name="audio"]').click();
await el("toolbar").locator('[data-name="bell"]').click();
await page.waitForFunction(() => /Audio · engine \d+% .* · [1-9]\d* playing · music on/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
const audioStatus = await el("status").textContent();
assert.doesNotMatch(audioStatus, /click to enable sound/, "the audio context runs");
await el("toolbar").locator('[data-name="music"]').click();
await page.waitForFunction(() => /music off/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
const litC = await lit();
if (shots) await page.screenshot({ path: join(shots, "scene-audio.png") });
assert.ok(litC > 1500, `the audio scene draws (${litC} lit pixels)`);

// Stage D: terrain, maze, and agents; the navmesh bakes and agents arrive; gust and a new hill.
await el("toolbar").locator('[data-name="world"]').click();
await page.waitForFunction(() => /World & navigation · arrivals [1-9]\d* · walkable cells [1-9]/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""), null, { timeout: 30000 });
await el("toolbar").locator('[data-name="gust"]').click();
await el("toolbar").locator('[data-name="hill"]').click();
await page.waitForFunction(() => /\(gust\)/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
await page.waitForTimeout(800);
const litD = await lit();
if (shots) await page.screenshot({ path: join(shots, "scene-world.png") });
assert.ok(litD > 3000, `the world scene draws (${litD} lit pixels)`);

// Stage E: the overlay fades in; the real mouse lights and clicks a gem, picks a quality, and drags the card into the bin.
await el("toolbar").locator('[data-name="ui"]').click();
await page.waitForTimeout(600);
const hud = await el("hud").boundingBox();
assert.ok(hud.height > 220, `the overlay grew to fit (${hud.height}px)`);
assert.equal(await el("hud").evaluate((e) => getComputedStyle(e).pointerEvents), "auto");
const box = await el("view").boundingBox();
/** Where a world point shows in the view (the stage E camera: from (502, 4, 12) at (502, 1.2, 0), fov 45). */
const onScreen = ([x, y, z]) => {
  const f = [0, -2.8, -12].map((v) => v / Math.hypot(2.8, 12));
  const u = [0, -f[2], f[1]];
  const d = [x - 502, y - 4, z - 12];
  const depth = d[1] * f[1] + d[2] * f[2];
  const half = Math.tan((45 * Math.PI) / 360);
  return { x: box.x + ((d[0] / (depth * half * (box.width / box.height)) + 1) / 2) * box.width, y: box.y + ((1 - (d[1] * u[1] + d[2] * u[2]) / (depth * half)) / 2) * box.height };
};
const gem = onScreen([503, 1.4, 0]);
await page.mouse.move(gem.x, gem.y);
await page.waitForFunction(() => /pointer over gemBlue/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
await page.mouse.click(gem.x, gem.y);
await page.waitForFunction(() => /clicks 1 · .* · clicked gemBlue/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
await el("qHigh").locator("input").click();
await page.waitForFunction(() => /quality high/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
assert.equal(await el("qMid").locator("input").isChecked(), false);
const card = await el("card").boundingBox();
const bin = await el("bin").boundingBox();
await page.mouse.move(card.x + 20, card.y + 15);
await page.mouse.down();
for (let i = 1; i <= 8; i++) await page.mouse.move(card.x + 20 + ((bin.x + 40 - card.x - 20) * i) / 8, card.y + 15 + ((bin.y + 20 - card.y - 15) * i) / 8);
await page.waitForTimeout(100);
if (shots) await page.screenshot({ path: join(shots, "scene-ui-drag.png") });
await page.mouse.up();
await page.waitForFunction(() => /card dropped on bin/.test(document.querySelector('[data-ui-id="tip"]')?.textContent ?? ""));
const landed = await el("card").boundingBox();
assert.ok(Math.abs(landed.x - (hud.x + 160)) < 3, `the card sits in the bin (${landed.x} vs ${hud.x + 160})`);
const litE = await lit();
if (shots) await page.screenshot({ path: join(shots, "scene-ui.png") });
assert.ok(litE > 1500, `the UI scene draws (${litE} lit pixels)`);
// The toolbar stays on one line at 1280 px.
assert.ok((await el("toolbar").boundingBox()).height <= 40);
const rows = await el("toolbar").locator("button").evaluateAll((bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size);
assert.equal(rows, 1, "toolbar buttons are on one row");
assert.ok(await el("toolbar").evaluate((e) => e.firstElementChild ? e.scrollWidth <= e.clientWidth + 1 : true), "the toolbar fits without scrolling at 1280 px");
// Stage F: the orbit camera turns by dragging, the ride camera follows the train, and the timeline plays the show.
await el("toolbar").locator('[data-name="direction"]').click();
await page.waitForFunction(() => /Direction · train \d+% around · camera orbit/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
const vb = await el("view").boundingBox();
await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2);
await page.mouse.down();
await page.mouse.move(vb.x + vb.width / 2 + 200, vb.y + vb.height / 2, { steps: 8 });
await page.mouse.up();
await page.mouse.wheel(0, -300);
await el("toolbar").locator('[data-name="show"]').click();
await page.waitForFunction(() => /show \d\.\d s · cue: (curtain up|half way)/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
await page.waitForTimeout(800);
const litF = await lit();
if (shots) await page.screenshot({ path: join(shots, "scene-direction.png") });
assert.ok(litF > 2000, `the direction scene draws (${litF} lit pixels)`);
await el("toolbar").locator('[data-name="ride"]').click();
await page.waitForFunction(() => /camera ride/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""));
await page.waitForTimeout(1200);
if (shots) await page.screenshot({ path: join(shots, "scene-ride.png") });
await page.waitForFunction(() => /cue: ended/.test(document.querySelector('[data-ui-id="status"]')?.textContent ?? ""), null, { timeout: 10000 });

// Leaving the scene fades the overlay out and lets the pointer through.
await el("toolbar").locator('[data-name="physics2d"]').click();
await page.waitForTimeout(500);
assert.equal(await el("hud").evaluate((e) => getComputedStyle(e).pointerEvents), "none");

assert.deepEqual(errors, []);
assert.deepEqual(blocked, []);
await browser.close();
console.log(`scene gallery web smoke test passed: file://, offline, 2D (${before} lit pixels) and 3D (${lit3d}) physics, animation (${litB}), audio (${litC}), world (${litD}), UI and events (${litE}), direction (${litF}), keyboard, mouse, toolbar`);
