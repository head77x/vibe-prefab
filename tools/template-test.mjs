// SPDX-License-Identifier: Apache-2.0
// Checks templates/app the way an app repository uses Vibe Prefab: packs this package (npm pack), copies the
// template to a temporary folder, installs the packed package in place of the git dependency, and runs the
// template's manifest check, typecheck, and tests. `npm run template:test` runs it; it needs network for npm install.
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = await mkdtemp(join(tmpdir(), "vibe-prefab-template-"));
const npm = (args, cwd) => execFileSync("npm", args, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });

const tarball = join(work, npm(["pack", "--pack-destination", work, "--silent"], root).trim().split("\n").pop());
const app = join(work, "app");
await cp(join(root, "templates/app"), app, { recursive: true, filter: (src) => !/[\\/](node_modules|dist)$/.test(src) });
const pkg = JSON.parse(await readFile(join(app, "package.json"), "utf8"));
pkg.dependencies["vibe-prefab"] = `file:${tarball}`;
await writeFile(join(app, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);

npm(["install", "--no-audit", "--no-fund"], app);
// The committed component.json must be what the manifest tool makes from index.ts.
const manifestFile = join(app, "apps/hello/components/click-counter/component.json");
const committed = await readFile(manifestFile, "utf8");
npm(["run", "manifest", "--", "apps/hello/components/click-counter"], app);
if ((await readFile(manifestFile, "utf8")) !== committed) throw new Error("templates/app: click-counter/component.json is out of date; regenerate it with the manifest tool.");
process.stdout.write(npm(["run", "typecheck"], app));
process.stdout.write(npm(["test"], app));
console.log(`template ok (${app})`);
