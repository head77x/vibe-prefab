// SPDX-License-Identifier: Apache-2.0
// Builds the component gallery. Works offline once `npm install` has run.
//   dist/component-gallery.html   one self-contained HTML file (open it from file://)
//   dist/app.test.mjs             headless tests for the gallery Program
//   dist/net-demo.mjs             the Node.js side: demo API over real HTTP, TCP and UDP echo servers
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSingleHtml } from "../../tools/single-html.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
await mkdir(dist, { recursive: true });

const { bytes } = await buildSingleHtml({ entry: join(here, "web/main.ts"), template: join(here, "web/index.html"), outfile: join(dist, "component-gallery.html") });
await build({ entryPoints: [join(here, "test/app.test.ts")], bundle: true, format: "esm", platform: "node", target: "node20", outfile: join(dist, "app.test.mjs"), packages: "external", logLevel: "warning" });
await build({ entryPoints: [join(here, "cli/net-demo.ts")], bundle: true, format: "esm", platform: "node", target: "node22", outfile: join(dist, "net-demo.mjs"), packages: "external", logLevel: "warning" });
console.log(`built examples/component-gallery/dist/component-gallery.html (${(bytes / 1024).toFixed(1)} KB)`);
