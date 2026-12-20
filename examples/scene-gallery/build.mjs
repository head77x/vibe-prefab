// SPDX-License-Identifier: Apache-2.0
// Builds the scene gallery. Works offline once `npm install` has run.
//   dist/scene-gallery.html   one self-contained HTML file (open it from file://)
//   dist/app.test.mjs         headless tests for the scene Program
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSingleHtml } from "../../tools/single-html.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
await mkdir(dist, { recursive: true });
const { bytes } = await buildSingleHtml({ entry: join(here, "web/main.ts"), template: join(here, "web/index.html"), outfile: join(dist, "scene-gallery.html") });
await build({ entryPoints: [join(here, "test/app.test.ts")], bundle: true, format: "esm", platform: "node", target: "node22", outfile: join(dist, "app.test.mjs"), packages: "external", logLevel: "warning" });
console.log(`built examples/scene-gallery/dist/scene-gallery.html (${(bytes / 1024).toFixed(1)} KB)`);
