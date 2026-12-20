// SPDX-License-Identifier: Apache-2.0
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { catalog, listComponents } from "./catalog.js";
import { interfaces } from "./interfaces/index.js";
import { checkComponent, validateManifest } from "./schema.js";

/** Check every catalog component: manifest shape, and manifest against the class. */
export function validateCatalog(): string[] {
  const errors: string[] = [];
  const interfaceNames = Object.keys(interfaces);
  for (const name of listComponents()) {
    const { manifest, type } = catalog[name] as (typeof catalog)[string];
    const problems = [...validateManifest(manifest, { interfaceNames }), ...checkComponent(type, manifest, interfaces)];
    if (manifest.name !== name) problems.push(`catalog key does not match manifest name "${manifest.name}".`);
    for (const problem of problems) errors.push(`${name}: ${problem}`);
  }
  return errors;
}

function isMain(): boolean {
  const entry = process.argv[1];
  return typeof entry === "string" && import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isMain()) {
  const errors = validateCatalog();
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exitCode = 1;
  } else {
    for (const name of listComponents()) {
      const m = catalog[name]?.manifest;
      console.log(`ok ${name} (${m?.platform}${m?.implements ? `, implements ${m.implements.join(", ")}` : ""})`);
    }
  }
}
