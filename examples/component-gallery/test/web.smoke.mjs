// SPDX-License-Identifier: Apache-2.0
// Smoke test for dist/component-gallery.html in a real browser, from file:// with every non-file request
// blocked: the frame lays out, real DOM events reach the controls (typing, clicks, menu, keys, drag), and
// dialogs open and close. GALLERY_SCREENSHOTS=<folder> saves screenshots of each tab.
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
// The gallery's Node.js side: the demo API over real HTTP (with CORS), for the "real network" switch.
process.env.GALLERY_QUIET = "1";
const { startNetDemo } = await import(pathToFileURL(join(here, "../dist/net-demo.mjs")).href);
const netDemo = await startNetDemo(0);
const url = pathToFileURL(join(here, "../dist/component-gallery.html")).href;
const shots = process.env.GALLERY_SCREENSHOTS;
// A fake camera, so TCameraComponent shows a picture without a real device.
const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const blocked = [];
await page.route("**/*", (route) => {
  const u = route.request().url();
  if (u.startsWith("file:") || u.startsWith("data:") || u.startsWith("blob:") || u.startsWith(netDemo.url)) return route.continue();
  blocked.push(u);
  return route.abort();
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(url);

const el = (id) => page.locator(`[data-ui-id="${id}"]`);
const firstLog = () => el("log").locator("li").first().textContent();
await el("edit").locator("input").waitFor();
if (shots) await page.screenshot({ path: join(shots, "gallery-standard.png") });

// Layout: tree on the left, log on the right, tabs between, status bar at the bottom.
const box = async (id) => el(id).boundingBox();
const [tree, tabs, log, status] = [await box("tree"), await box("tabs"), await box("logPanel"), await box("status")];
assert.equal(tree.x, 0);
assert.ok(tabs.x >= tree.width && tabs.x + tabs.width <= log.x, "tabs sit between tree and log");
assert.equal(Math.round(status.y + status.height), 1000);

// Typing in a real input fires OnChange; the mask formats as you type.
await el("edit").locator("input").fill("Hello Delphi");
await page.waitForFunction(() => [...document.querySelectorAll('[data-ui-id="log"] li')].some((li) => li.textContent === "edit.OnChange  text=Hello Delphi"), null, { timeout: 5000 });
assert.match(await el("log").locator("li").allTextContents().then((rows) => rows.join("\n")), /edit\.OnChange  text=Hello Delphi/);
await el("phone").locator("input").pressSequentially("01012345678");
assert.equal(await el("phone").locator("input").inputValue(), "010-1234-5678");

// Lists, check boxes, combo boxes.
await el("listMulti").locator("li").nth(1).click();
await el("listMulti").locator("li").nth(3).click({ modifiers: ["Control"] });
assert.match(await firstLog(), /listMulti\.OnClick .*selected=\[1,3\]/);
// A check list box: clicking an item's check box fires OnClickCheck (the click lands on the <input> inside the <li>).
await el("listBox").locator("li").nth(2).locator("input[data-check]").click();
await page.waitForFunction(() => /listBox\.OnClickCheck /.test(document.querySelector('[data-ui-id="log"] li')?.textContent ?? ""), null, { timeout: 5000 });
assert.match(await firstLog(), /listBox\.OnClickCheck .*index=2 .*checked=true/);
assert.equal(await el("listBox").locator("li").nth(2).locator("input[data-check]").isChecked(), true);
// Double-click fires OnDblClick, though the first click redraws the list (the rows are updated, not replaced).
await el("listMulti").locator("li").nth(0).dblclick();
await page.waitForFunction(() => /listMulti\.OnDblClick /.test(document.querySelector('[data-ui-id="log"] li')?.textContent ?? ""), null, { timeout: 5000 });
assert.match(await firstLog(), /listMulti\.OnDblClick .*itemIndex=0/);
await el("switch").locator("input").check();
assert.match(await firstLog(), /switch\.OnClick  checked=true/);
await el("combo").locator("select").selectOption({ label: "RAD Studio" });
assert.match(await firstLog(), /combo\.OnChange  itemIndex=2 text=RAD Studio/);

// Main menu: hover opens the submenu; the item runs its action (MessageDlg) through the action list.
await el("menu").getByText("View", { exact: true }).hover();
await el("menu").getByText("Dialogs", { exact: true }).hover();
await el("menu").getByText("MessageDlg", { exact: true }).click();
await el("dialogs").getByText("Save changes before closing?").waitFor();
if (shots) await page.screenshot({ path: join(shots, "gallery-dialog.png") });
await el("dialogs").getByRole("button", { name: "No" }).click();
assert.equal(await firstLog(), "dialogs.ModalResult  button=No");
assert.equal(await el("dialogs").isVisible(), false);

// Tree picks the tab; the grid sorts and edits.
await el("tree").getByText("Additional", { exact: true }).click();
await el("grid").locator("th").nth(1).click();
await el("grid").locator("th").nth(1).click();
assert.equal(await el("grid").locator("tbody tr").first().locator("td").first().innerText(), "RAD Studio");
await el("grid").locator("tbody tr").nth(1).locator("td").nth(0).dblclick();
await el("grid").locator("td input").fill("Kylix 3");
await el("grid").locator("td input").press("Enter");
await el("grid").getByText("Kylix 3").waitFor();
assert.match(await firstLog(), /grid\.OnSetEditText  row=1 col=0 value=Kylix 3/);
const painted = await el("paint").evaluate((c) => {
  const d = c.getContext("2d").getImageData(30, 30, 1, 1).data;
  return [d[0], d[1], d[2]];
});
assert.deepEqual(painted, [10, 100, 214]);
if (shots) await page.screenshot({ path: join(shots, "gallery-additional.png") });

// Win32 tab: the track bar drives the progress bar; the calendar picks a day.
await el("tabs").getByRole("tab", { name: "Win32" }).click();
await el("slider").locator("input").fill("8");
assert.equal(await el("progress").getAttribute("aria-valuenow"), "80");
await el("calendar").locator('[data-date="2026-11-17"]').click();
assert.equal(await firstLog(), "calendar.OnChange  date=2026-11-17");
// TRichEdit: typing goes into the document-tree and is drawn back with the caret after it; a Korean IME
// composition (driven through Chromium's own IME input) commits each syllable once.
const rich = el("richEdit");
const richText = () => rich.evaluate((e) => e.textContent);
await rich.locator("p").click();
await page.keyboard.press("End");
await page.keyboard.type(" Hi");
await page.waitForFunction(() => document.querySelector('[data-ui-id="richEdit"]')?.textContent === "TRichEdit bold Hi");
const ime = await page.context().newCDPSession(page);
for (const [steps, syllable] of [[["ㅎ", "하", "한"], "한"], [["ㄱ", "그", "글"], "글"]]) {
  for (const text of steps) await ime.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  await ime.send("Input.insertText", { text: syllable });
}
await page.waitForFunction(() => document.querySelector('[data-ui-id="richEdit"]')?.textContent === "TRichEdit bold Hi한글", null, { timeout: 5000 }).catch(async () => {
  assert.fail(`IME text was not committed once: ${JSON.stringify(await richText())}`);
});
await page.keyboard.type("!");
await page.keyboard.press("Backspace");
await page.keyboard.press("Backspace");
await page.waitForFunction(() => document.querySelector('[data-ui-id="richEdit"]')?.textContent === "TRichEdit bold Hi한");
// Text typed after a bold word continues it, as in a word processor.
assert.equal(await rich.locator("span[style*='font-weight: 700']").textContent(), "bold Hi한");
if (shots) await page.screenshot({ path: join(shots, "gallery-win32.png") });

// System tab: the timer ticks, F3 opens the find dialog, the popup menu opens and closes.
await el("tabs").getByRole("tab", { name: "System" }).click();
await page.waitForFunction(() => /tick/.test(document.querySelector('[data-ui-id="timerLabel"]')?.textContent ?? ""));
await page.keyboard.press("F3");
await el("finder").locator('[data-field="findText"]').fill("TButton");
await el("finder").getByRole("button", { name: "Find Next" }).click();
assert.match(await firstLog(), /finder\.OnFind  findText=TButton/);
await el("finder").getByRole("button", { name: "Close" }).click();
await el("sysPopup").click();
await el("popup").getByText("About").waitFor();
if (shots) await page.screenshot({ path: join(shots, "gallery-system.png") });
await el("popup").getByText("About").click();
await el("dialogs").getByText("Vibe Prefab component gallery", { exact: false }).waitFor();
await page.keyboard.press("Escape");
assert.equal(await el("dialogs").isVisible(), false);

// Data tab: the grid moves the cursor, data-aware controls follow, the navigator posts, the detail follows the master.
await el("tabs").getByRole("tab", { name: "Data" }).click();
await el("dbGrid").getByText("Grace Hopper").click();
assert.equal(await el("dbName").locator("input").inputValue(), "Grace Hopper");
assert.equal(await el("dbText").textContent(), "Grace Hopper");
await el("dbOrders").getByText("Compiler").waitFor();
assert.equal(await el("ordersTotal").textContent(), "Orders total: 1260");
await el("dbName").locator("input").fill("Admiral Hopper");
await el("dbNav").locator('[data-name="post"]').click();
await el("dbGrid").getByText("Admiral Hopper").waitFor();
await el("dbFilter").locator("input").fill("vip and credit > 20000");
await el("dbFilter").locator("input").press("Enter");
assert.equal(await el("dbGrid").locator("tbody tr").count(), 1);
if (shots) await page.screenshot({ path: join(shots, "gallery-data.png") });

// Network tab: the built-in demo API (offline), REST into a grid, then the real network against the Node side.
await el("tabs").getByRole("tab", { name: "Network" }).click();
await el("btnHttpGet").click();
await page.waitForFunction(() => /^200 OK/.test(document.querySelector('[data-ui-id="netResponse"]')?.value ?? ""));
await el("btnRest").click();
await el("netGrid").getByText("Grace Hopper").waitFor();
await el("netReal").locator("input").check();
await el("netUrl").locator("input").fill(`${netDemo.url}/api/hello`);
await el("btnHttpGet").click();
await page.waitForFunction(() => /Hello from the built-in demo API/.test(document.querySelector('[data-ui-id="netResponse"]')?.value ?? "") && /realHttp/.test(document.querySelector('[data-ui-id="log"]')?.textContent ?? ""));
await el("wsUrl").locator("input").fill("ws://127.0.0.1:1");
await el("btnWsOpen").click();
await page.waitForFunction(() => /WebSocket: (error|closed)/.test(document.querySelector('[data-ui-id="wsState"]')?.textContent ?? ""));
if (shots) await page.screenshot({ path: join(shots, "gallery-network.png") });

// FMX tab: the 3D scene really draws in the viewport, animations move, shapes are SVG, the camera and media play.
await el("tabs").getByRole("tab", { name: "FMX" }).click();
await el("fmxViewport").locator("canvas").waitFor();
await page.waitForTimeout(400);
const viewport = await box("fmxViewport");
const png = (await page.screenshot({ clip: viewport })).toString("base64");
const lit = await page.evaluate(async (data) => {
  const image = new Image();
  image.src = `data:image/png;base64,${data}`;
  await image.decode();
  const copy = document.createElement("canvas");
  [copy.width, copy.height] = [140, 77];
  const ctx = copy.getContext("2d");
  ctx.drawImage(image, 0, 0, copy.width, copy.height);
  const px = ctx.getImageData(0, 0, copy.width, copy.height).data;
  let n = 0;
  for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - 0x1c) + Math.abs(px[i + 1] - 0x22) + Math.abs(px[i + 2] - 0x30) > 60) n++;
  return n;
}, png);
assert.ok(lit > 600, `the 3D scene draws in the TViewport3D control (${lit} lit pixels)`);
const angle = () => el("fmxSpinner").evaluate((e) => Number.parseFloat(e.style.rotate || "0"));
const before = await angle();
await page.waitForTimeout(300);
assert.notEqual(await angle(), before, "the float animation turns the shape");
assert.equal(await el("fmxStar").locator("svg path").count(), 1);
assert.match(await el("fmxStar").evaluate((e) => e.style.filter), /drop-shadow/);
await el("btnRun").click();
await page.waitForFunction(() => /fmxRunner\.OnFinish/.test(document.querySelector('[data-ui-id="log"]')?.textContent ?? ""), null, { timeout: 5000 });
await el("btnCamOpen").click();
await page.waitForFunction(() => (document.querySelector('[data-ui-id="fmxCamera"] video')?.videoWidth ?? 0) > 0, null, { timeout: 10000 });
await el("btnCamShot").click();
await page.waitForFunction(() => /^data:image\/png/.test(document.querySelector('[data-ui-id="fmxPhoto"] img')?.src ?? ""));
await el("fmxPlayer").locator("audio").evaluate((a) => a.play());
await page.waitForFunction(() => /fmxPlayer\.OnPlay/.test(document.querySelector('[data-ui-id="log"]')?.textContent ?? ""));
await el("btnLocate").click();
await page.waitForFunction(() => /Location: (?!asking)/.test(document.querySelector('[data-ui-id="fmxSensorText"]')?.textContent ?? ""), null, { timeout: 10000 });
if (shots) await page.screenshot({ path: join(shots, "gallery-fmx.png") });

// The splitter resizes the tree.
const handle = await box("split1");
await page.mouse.move(handle.x + 2, handle.y + 200);
await page.mouse.down();
await page.mouse.move(handle.x + 82, handle.y + 200, { steps: 4 });
await page.mouse.up();
assert.equal(Math.round((await box("tree")).width), 280);

// The refused WebSocket connection is reported by Chromium on the console too; that one is expected.
assert.deepEqual(errors.filter((e) => !/WebSocket connection to 'ws:\/\/127\.0\.0\.1:1\/' failed/.test(e)), []);
assert.deepEqual(blocked, []);
await browser.close();
await netDemo.stop();
console.log("component gallery web smoke test passed");
