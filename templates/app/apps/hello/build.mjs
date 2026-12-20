// Builds the hello app. Works offline once `npm install` has run.
//   dist/hello.html      one self-contained HTML file (open it from file://); it carries Vibe Prefab's license notice
//   dist/app.test.mjs    headless tests for the hello Program
import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSingleHtml } from "vibe-prefab/tools/single-html.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");

const { bytes } = await buildSingleHtml({ entry: join(here, "web/main.ts"), template: join(here, "web/index.html"), outfile: join(dist, "hello.html") });

await build({
  entryPoints: [join(here, "test/app.test.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  outfile: join(dist, "app.test.mjs"),
  packages: "external",
  logLevel: "warning",
});

console.log(`built apps/hello/dist/hello.html (${(bytes / 1024).toFixed(1)} KB)`);
