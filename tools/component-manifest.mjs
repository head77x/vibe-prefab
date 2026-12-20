// SPDX-License-Identifier: Apache-2.0
// Generate component.json from a component's TypeScript source, so manifests always match the code.
//
//   node tools/component-manifest.mjs <component folder> [more folders…]
//
// It reads index.ts with the TypeScript compiler:
//   - the exported class extending Component, and its JSDoc (the description)
//   - class JSDoc tags: @platform any|browser|node, @implements name[, name], @tags a, b, @version 0.1.0
//   - public fields → properties (type from the source, description from JSDoc, default from a real instance)
//   - public methods → actions (JSDoc description; payload fields from the first parameter's type);
//     a JSDoc "@replies field: type - description" line per field documents the answer
//   - start / update / destroy → lifecycle
// Defaults come from bundling index.ts with esbuild and instantiating the class.
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const HOOKS = new Set(["start", "update", "destroy"]);

const jsdoc = (node) => {
  const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
  const text = docs.map((d) => (typeof d.comment === "string" ? d.comment : (d.comment ?? []).map((c) => c.text).join(""))).join("\n").trim();
  const tags = {};
  for (const d of docs) for (const tag of d.tags ?? []) {
    const comment = typeof tag.comment === "string" ? tag.comment : (tag.comment ?? []).map((c) => c.text).join("");
    // @implements is a JSDoc tag TypeScript parses itself: the name is in tag.class, not the comment.
    const value = ts.isJSDocImplementsTag?.(tag) ? `${tag.class.getText()} ${comment}` : comment;
    (tags[tag.tagName.text] ??= []).push(value.trim());
  }
  return { text: text.replace(/\s*\n\s*/g, " "), tags };
};

const humanize = (name) => name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
const jsonable = (value) => {
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return true;
  if (Array.isArray(value)) return value.every(jsonable);
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) return Object.values(value).every(jsonable);
  return false;
};

async function instance(file, className) {
  // Inside the repository, so packages left external (three, happy-dom…) resolve from node_modules.
  const cache = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", ".cache");
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(join(cache, "manifest-"));
  const out = join(dir, "c.mjs");
  await build({ entryPoints: [file], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error", packages: "external" });
  const mod = await import(pathToFileURL(out).href);
  await rm(dir, { recursive: true, force: true });
  return new mod[className]();
}

async function generate(folder) {
  const file = resolve(folder, "index.ts");
  const source = await readFile(file, "utf8");
  const program = ts.createProgram([file], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, strict: true, lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"], resolveJsonModule: true, skipLibCheck: true });
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(file);
  const cls = sf.statements.find((s) => ts.isClassDeclaration(s) && s.name && s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) && s.heritageClauses?.some((h) => h.types.some((t) => t.expression.getText(sf) === "Component")));
  if (!cls) throw new Error(`${file}: no exported class extending Component`);
  const className = cls.name.text;
  const doc = jsdoc(cls);
  const live = await instance(file, className);
  const isPublic = (m) => !(ts.getCombinedModifierFlags(m) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) && m.name && !ts.isPrivateIdentifier(m.name);

  const properties = {};
  for (const m of cls.members.filter((m) => ts.isPropertyDeclaration(m) && isPublic(m))) {
    const name = m.name.getText(sf);
    const type = m.type ? m.type.getText(sf).replace(/\s+/g, " ") : checker.typeToString(checker.getTypeAtLocation(m));
    const field = { type, description: jsdoc(m).text || `The ${humanize(name)}.` };
    const value = live[name];
    field.default = jsonable(value) ? value : null;
    properties[name] = field;
  }

  const actions = {};
  const lifecycle = [];
  for (const m of cls.members.filter((m) => ts.isMethodDeclaration(m) && isPublic(m))) {
    const name = m.name.getText(sf);
    if (HOOKS.has(name)) {
      lifecycle.push(name);
      continue;
    }
    const d = jsdoc(m);
    const action = { description: d.text || `${humanize(name)}.` };
    const param = m.parameters[0];
    if (param) {
      const payload = {};
      const ptype = checker.getTypeAtLocation(param);
      const defaults = new Map();
      if (ts.isObjectBindingPattern(param.name)) for (const el of param.name.elements) if (el.initializer) defaults.set((el.propertyName ?? el.name).getText(sf), el.initializer.getText(sf));
      for (const prop of checker.getPropertiesOfType(ptype)) {
        const decl = prop.valueDeclaration ?? prop.declarations?.[0];
        const optional = (prop.flags & ts.SymbolFlags.Optional) !== 0;
        const field = { type: checker.typeToString(checker.getTypeOfSymbolAtLocation(prop, param)), description: (decl && jsdoc(decl).text) || `The ${humanize(prop.name)}.` };
        if (!optional && !defaults.has(prop.name)) field.required = true;
        payload[prop.name] = field;
      }
      if (Object.keys(payload).length > 0) action.payload = payload;
    }
    if (d.tags.replies) {
      action.replies = {};
      for (const line of d.tags.replies.join("\n").split("\n")) {
        const match = /^(\w+)\s*:\s*([^-]+?)\s*-\s*(.+)$/.exec(line.trim());
        if (match) action.replies[match[1]] = { type: match[2], description: match[3] };
      }
    }
    actions[name] = action;
  }

  const manifest = {
    name: basename(resolve(folder)),
    class: className,
    version: doc.tags.version?.[0] ?? "0.1.0",
    language: "typescript",
    description: doc.text,
    platform: doc.tags.platform?.[0] ?? "any",
  };
  if (doc.tags.implements) manifest.implements = doc.tags.implements.join(",").split(/[,\s]+/).filter(Boolean);
  Object.assign(manifest, { properties, actions, lifecycle });
  if (doc.tags.tags) manifest.tags = doc.tags.tags.join(",").split(",").map((t) => t.trim()).filter(Boolean);
  await writeFile(join(folder, "component.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return `${manifest.name}: ${Object.keys(properties).length} properties, ${Object.keys(actions).length} actions`;
}

const folders = process.argv.slice(2);
if (folders.length === 0) {
  console.error("Usage: node tools/component-manifest.mjs <component folder> [more folders…]");
  process.exitCode = 1;
}
for (const folder of folders) console.log(await generate(folder));
