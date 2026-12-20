// SPDX-License-Identifier: Apache-2.0
// Every framework, tool, and example source file starts with the Apache-2.0 SPDX line (after a shebang, if any).
// templates/ is left out: its files are starting points for other people's apps, which carry their own license.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPDX = "// SPDX-License-Identifier: Apache-2.0";

async function* sources(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (["node_modules", "dist"].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(ts|mjs)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) yield path;
  }
}

test("license headers: every source file carries the SPDX line", async () => {
  const missing = [];
  for (const dir of ["languages/typescript/src", "tools", "examples"]) {
    for await (const file of sources(join(root, dir))) {
      const lines = (await readFile(file, "utf8")).split("\n");
      const first = lines[0]?.startsWith("#!") ? lines[1] : lines[0];
      if (first !== SPDX) missing.push(relative(root, file));
    }
  }
  assert.deepEqual(missing, [], `add "${SPDX}" as the first line`);
});
