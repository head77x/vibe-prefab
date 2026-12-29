// SPDX-License-Identifier: Apache-2.0
// Tests for the shared single-HTML build (run by npm test).
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildSingleHtml } from "./single-html.mjs";

const fixture = async () => {
  const dir = await mkdtemp(join(tmpdir(), "single-html-"));
  await writeFile(join(dir, "main.ts"), 'const n: number = 2;\ndocument.title = `x${n}</script>`;\n');
  await writeFile(join(dir, "index.html"), "<!doctype html><html><head><title>t</title></head><body><script>/*APP_SCRIPT*/</script></body></html>");
  return dir;
};

test("single-html: one HTML file with the script inlined", async () => {
  const dir = await fixture();
  const { files } = await buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: join(dir, "dist/app.html") });
  assert.deepEqual(await readdir(join(dir, "dist")), ["app.html"]);
  assert.deepEqual(files, [join(dir, "dist/app.html")]);
  const html = await readFile(join(dir, "dist/app.html"), "utf8");
  assert.match(html, /<\\\/script>/, "a </script inside the bundle is escaped");
  assert.doesNotMatch(html, /rel="manifest"/);
});

test("single-html: offline also writes sw.js and the web app manifest, and links the manifest", async () => {
  const dir = await fixture();
  const out = join(dir, "dist/game.html");
  await buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: out, offline: { name: "Game", themeColor: "#112233", files: ["assets.json"] } });
  assert.deepEqual((await readdir(join(dir, "dist"))).sort(), ["game.html", "game.webmanifest", "sw.js"]);
  const html = await readFile(out, "utf8");
  assert.match(html, /<link rel="manifest" href="game.webmanifest"><meta name="theme-color" content="#112233"><\/head>/);
  assert.deepEqual(JSON.parse(await readFile(join(dir, "dist/game.webmanifest"), "utf8")).start_url, "game.html");
  const sw = await readFile(join(dir, "dist/sw.js"), "utf8");
  assert.doesNotThrow(() => new Function("self", sw), "sw.js is valid JavaScript");
  assert.match(sw, /\(self, "[0-9a-f]{16}", "prefab-shell", /);
  assert.match(sw, /\["game.html","game.webmanifest","assets.json"\]/);
  // Same input, same worker; changed input, a new version (so browsers install the new build).
  await buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: out, offline: { name: "Game", themeColor: "#112233", files: ["assets.json"] } });
  assert.equal(await readFile(join(dir, "dist/sw.js"), "utf8"), sw);
  await writeFile(join(dir, "main.ts"), "document.title = 'v2';\n");
  await buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: out, offline: { name: "Game" } });
  assert.notEqual(await readFile(join(dir, "dist/sw.js"), "utf8"), sw);
});

test("single-html: a CSS file is bundled and inlined before </head>", async () => {
  const dir = await fixture();
  await writeFile(join(dir, "app.css"), "body{--brand:#5e6ad2} .hero{color:var(--brand)}\n");
  await buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: join(dir, "dist/app.html"), css: join(dir, "app.css") });
  const html = await readFile(join(dir, "dist/app.html"), "utf8");
  assert.match(html, /<style>[\s\S]*--brand:#5e6ad2[\s\S]*<\/style><\/head>/);
});

test("single-html: /*APP_STYLE*/ is replaced when the template has that placeholder", async () => {
  const dir = await fixture();
  await writeFile(join(dir, "index.html"), "<!doctype html><html><head><style>/*APP_STYLE*/</style></head><body><script>/*APP_SCRIPT*/</script></body></html>");
  await writeFile(join(dir, "app.css"), ".chip{border-radius:8px}\n");
  await buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: join(dir, "dist/app.html"), css: join(dir, "app.css") });
  const html = await readFile(join(dir, "dist/app.html"), "utf8");
  assert.match(html, /\.chip\{border-radius:8px\}/);
  assert.doesNotMatch(html, /\/\*APP_STYLE\*\//);
});

test("single-html: tailwind without the compiler installed fails with a clear error", async () => {
  const dir = await fixture();
  await assert.rejects(
    () => buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: join(dir, "dist/app.html"), tailwind: true }),
    /tailwindcss nor @tailwindcss\/cli is installed/,
  );
});

test("single-html: license notices of the bundled code are kept", async () => {
  const dir = await fixture();
  await writeFile(join(dir, "lib.ts"), "/*! @license Example Lib, Copyright 2026 Someone. MIT */\nexport const v = 1;\n");
  await writeFile(join(dir, "main.ts"), 'import { v } from "./lib.js";\ndocument.title = `x${v}`;\n');
  await buildSingleHtml({ entry: join(dir, "main.ts"), template: join(dir, "index.html"), outfile: join(dir, "dist/app.html") });
  assert.match(await readFile(join(dir, "dist/app.html"), "utf8"), /Example Lib, Copyright 2026 Someone\. MIT/);
});
