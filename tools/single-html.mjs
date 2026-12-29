// SPDX-License-Identifier: Apache-2.0
// Shared build helper: bundle a TypeScript entry with esbuild and inline it into an HTML
// template, producing one self-contained HTML file that works from file:// with no network.
// Works offline once `npm install` has run (esbuild is a local native binary).
//
// With `offline`, it also writes, next to the HTML, the files that let the page open without a network when it
// is served over http(s): sw.js (a Service Worker that keeps the app's files cached; register it with the
// offline-shell component) and <name>.webmanifest (so the page can be installed as an app), and links the
// manifest from the HTML. Resources (assets) stay separate files; asset-library downloads them.
//
// Optional `css` (a CSS entry file) and/or `tailwind` compile styles and inline them as /*APP_STYLE*/ or a
// <style> tag before </head>. Tailwind runs only when the project already has tailwindcss or @tailwindcss/cli.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const WORKER = join(dirname(fileURLToPath(import.meta.url)), "../languages/typescript/src/components/offline-shell/worker.ts");

/** serviceWorkerSource and webManifestSource from the offline-shell component's worker.ts. */
async function workerModule() {
  const out = await build({ entryPoints: [WORKER], bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "warning" });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
}

export const SCRIPT_PLACEHOLDER = "/*APP_SCRIPT*/";
export const STYLE_PLACEHOLDER = "/*APP_STYLE*/";

/**
 * @param {{ entry: string, template: string, outfile: string, define?: Record<string, string>,
 *   css?: string, tailwind?: boolean | { input?: string, content?: string[] },
 *   offline?: { name: string, shortName?: string, themeColor?: string, backgroundColor?: string, icons?: { src: string, sizes: string, type?: string }[], files?: string[] } }} options
 *   entry    TypeScript entry point for the page
 *   template HTML file that contains `<script>/*APP_SCRIPT*\/</script>` (and `</head>` when offline)
 *   outfile  where to write the finished HTML
 *   define   optional build-time constants (esbuild define), such as an embedded script
 *   css      optional CSS entry; bundled with esbuild, or compiled with Tailwind when it imports tailwindcss
 *   tailwind true, or { input, content }, to compile Tailwind CSS from the project (needs tailwindcss installed there)
 *   offline  also write sw.js and <name>.webmanifest beside the HTML; files lists more files (relative to the
 *            HTML, such as an asset manifest) for the worker to keep
 * @returns {Promise<{ bytes: number, files: string[] }>} the HTML size, and every file written
 */
export async function buildSingleHtml({ entry, template, outfile, define = {}, css, tailwind, offline }) {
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
  const styles = await compileCss({ css, tailwind, from: dirname(entry) });
  if (styles) output = injectCss(output, styles, template);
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

function injectCss(html, css, template) {
  const safe = css.replace(/<\/(style)/gi, "<\\/$1");
  if (html.includes(STYLE_PLACEHOLDER)) return html.replace(STYLE_PLACEHOLDER, () => safe);
  if (html.includes("</head>")) return html.replace("</head>", () => `<style>${safe}</style></head>`);
  throw new Error(`${template} needs ${STYLE_PLACEHOLDER} or </head> to inline CSS.`);
}

async function compileCss({ css, tailwind, from }) {
  if (!css && !tailwind) return "";
  const tw = tailwind === true ? {} : tailwind || null;
  const input = tw?.input ?? css;
  let source = "";
  if (input) source = await readFile(input, "utf8");
  const wantsTailwind = Boolean(tw) || /@import\s+["']tailwindcss["']/.test(source);
  if (wantsTailwind) return compileTailwind({ input, content: tw?.content, from, source });
  if (!css) return "";
  const bundled = await build({
    entryPoints: [css],
    bundle: true,
    write: false,
    minify: true,
    logLevel: "warning",
    loader: { ".css": "css" },
  });
  return bundled.outputFiles[0].text;
}

async function compileTailwind({ input, content, from, source }) {
  const cli = await findTailwindCli(from);
  if (!cli) {
    throw new Error('Tailwind CSS was requested but neither tailwindcss nor @tailwindcss/cli is installed in this project. Add one of them, or pass css without tailwind.');
  }
  const dir = await mkdtemp(join(tmpdir(), "vp-tailwind-"));
  try {
    let infile = input;
    if (!infile) {
      infile = join(dir, "input.css");
      const sources = (content ?? []).map((path) => `@source "${path.replace(/\\/g, "/")}";`).join("\n");
      await writeFile(infile, `@import "tailwindcss";\n${sources}\n`);
    } else if (content?.length && !/@source\b/.test(source ?? "")) {
      infile = join(dir, "input.css");
      const sources = content.map((path) => `@source "${path.replace(/\\/g, "/")}";`).join("\n");
      await writeFile(infile, `${source}\n${sources}\n`);
    }
    const outfile = join(dir, "out.css");
    await run(cli.command, [...cli.args, "-i", infile, "-o", outfile], { cwd: from });
    return await readFile(outfile, "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function findTailwindCli(from) {
  const roots = [];
  for (let dir = from, i = 0; i < 8; i++) {
    roots.push(dir);
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  roots.push(process.cwd());
  for (const root of roots) {
    for (const name of ["tailwindcss", "tailwindcss.cmd"]) {
      const bin = join(root, "node_modules", ".bin", name);
      if (await exists(bin)) return { command: bin, args: [] };
    }
    const v4 = join(root, "node_modules", "@tailwindcss", "cli", "dist", "index.mjs");
    if (await exists(v4)) return { command: process.execPath, args: [v4] };
  }
  return null;
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function run(command, args, { cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    child.stderr.on("data", (chunk) => {
      err += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Tailwind CSS compile failed (${code}): ${err.trim() || command}`));
    });
  });
}
