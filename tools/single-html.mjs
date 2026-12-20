// SPDX-License-Identifier: Apache-2.0
// Shared build helper: bundle a TypeScript entry with esbuild and inline it into an HTML
// template, producing one self-contained HTML file that works from file:// with no network.
// Works offline once `npm install` has run (esbuild is a local native binary).
//
// With `offline`, it also writes, next to the HTML, the files that let the page open without a network when it
// is served over http(s): sw.js (a Service Worker that keeps the app's files cached; register it with the
// offline-shell component) and <name>.webmanifest (so the page can be installed as an app), and links the
// manifest from the HTML. Resources (assets) stay separate files; asset-library downloads them.
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WORKER = join(dirname(fileURLToPath(import.meta.url)), "../languages/typescript/src/components/offline-shell/worker.ts");

/** serviceWorkerSource and webManifestSource from the offline-shell component's worker.ts. */
async function workerModule() {
  const out = await build({ entryPoints: [WORKER], bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "warning" });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
}

export const SCRIPT_PLACEHOLDER = "/*APP_SCRIPT*/";

/**
 * @param {{ entry: string, template: string, outfile: string, define?: Record<string, string>,
 *   offline?: { name: string, shortName?: string, themeColor?: string, backgroundColor?: string, icons?: { src: string, sizes: string, type?: string }[], files?: string[] } }} options
 *   entry    TypeScript entry point for the page
 *   template HTML file that contains `<script>/*APP_SCRIPT*\/</script>` (and `</head>` when offline)
 *   outfile  where to write the finished HTML
 *   define   optional build-time constants (esbuild define), such as an embedded script
 *   offline  also write sw.js and <name>.webmanifest beside the HTML; files lists more files (relative to the
 *            HTML, such as an asset manifest) for the worker to keep
 * @returns {Promise<{ bytes: number, files: string[] }>} the HTML size, and every file written
 */
export async function buildSingleHtml({ entry, template, outfile, define = {}, offline }) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    minify: true,
    // Keep license notices (/*! … */, @license) of the bundled code at the end of the script: Vibe Prefab's
    // Apache-2.0 notice and those of libraries such as three.js travel with the app.
    legalComments: "eof",
    define,
    write: false,
    logLevel: "warning",
  });
  // A "</script" inside the bundle would end the inline <script> tag early.
  const script = result.outputFiles[0].text.replace(/<\/(script)/gi, "<\\/$1");
  const html = await readFile(template, "utf8");
  if (!html.includes(SCRIPT_PLACEHOLDER)) {
    throw new Error(`${template} is missing the ${SCRIPT_PLACEHOLDER} placeholder.`);
  }
  let output = html.replace(SCRIPT_PLACEHOLDER, () => script);
  await mkdir(dirname(outfile), { recursive: true });
  if (!offline) {
    await writeFile(outfile, output);
    return { bytes: Buffer.byteLength(output), files: [outfile] };
  }
  if (!output.includes("</head>")) throw new Error(`${template} needs a </head> for the offline build's manifest link.`);
  const page = basename(outfile);
  const manifestName = `${page.replace(/\.html?$/i, "")}.webmanifest`;
  const { serviceWorkerSource, webManifestSource } = await workerModule();
  const manifest = webManifestSource({ name: offline.name, shortName: offline.shortName, startURL: page, themeColor: offline.themeColor, backgroundColor: offline.backgroundColor, icons: offline.icons });
  const head = [`<link rel="manifest" href="${manifestName}">`, ...(offline.themeColor ? [`<meta name="theme-color" content="${offline.themeColor}">`] : [])].join("");
  output = output.replace("</head>", () => `${head}</head>`);
  const files = [page, manifestName, ...(offline.files ?? [])];
  const version = createHash("sha256").update(output).update(manifest).update(JSON.stringify(files)).digest("hex").slice(0, 16);
  const worker = serviceWorkerSource({ version, files });
  const swFile = join(dirname(outfile), "sw.js");
  const manifestFile = join(dirname(outfile), manifestName);
  await writeFile(outfile, output);
  await writeFile(manifestFile, manifest);
  await writeFile(swFile, worker);
  return { bytes: Buffer.byteLength(output), files: [outfile, manifestFile, swFile] };
}
