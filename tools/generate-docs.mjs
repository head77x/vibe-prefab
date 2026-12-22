// SPDX-License-Identifier: Apache-2.0
// Generates the AI-ready catalog docs from the component manifests and the interface definitions, so they can
// never drift from the code:
//   docs/components.md            one line per component, and components by tag: pick what to use
//   docs/components/<name>.md     each component in full: import, placement, properties, actions, replies, events
//   docs/interfaces.md            the interfaces and the actions every implementation answers
//   llms-full.txt                 docs/ai-guide.md + all of the above, for an AI to read in one pass
// Needs the compiled catalog (npm run build) for the interfaces. `npm run docs:generate` builds and writes;
// `node tools/generate-docs.mjs --check` fails when a file is out of date (npm test runs it).
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "languages/typescript/src");
const check = process.argv.includes("--check");

/**
 * Address keys whose component is not found by its name or by the interface it implements. A default address in
 * a manifest that resolves to no component makes this script fail, so add new ones here.
 */
const KEY_ALIASES = { world: "physics-world", navmesh: "nav-mesh", assets: "asset-library", score: "score-keeper", document: "document-tree" };

const names = (await readdir(join(src, "components"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const manifests = [];
for (const name of names) manifests.push(JSON.parse(await readFile(join(src, "components", name, "component.json"), "utf8")));
const byName = new Map(manifests.map((m) => [m.name, m]));
const { interfaces } = await import(pathToFileURL(join(root, "languages/typescript/dist/interfaces/index.js")).href);

const isAddress = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && typeof v.component === "string" && Object.keys(v).every((k) => k === "thing" || k === "component");
const show = (v) => JSON.stringify(v)?.replace(/"([a-zA-Z_$][\w$]*)":/g, "$1:") ?? "undefined";
const short = (v) => {
  const s = show(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};
const oneLine = (s = "") => s.replace(/\s+/g, " ").trim();
const firstSentence = (s = "") => {
  const text = oneLine(s);
  const m = text.match(/^(.+?[.!?])(\s|$)/);
  return m ? m[1] : text;
};
const at = (a) => (a.thing ? `${a.thing}/${a.component}` : `${a.component} (same Thing)`);

/** Which component an address key means: by name, by the interface it implements, or by KEY_ALIASES. */
function resolveKey(key) {
  if (byName.has(key)) return [key];
  if (KEY_ALIASES[key]) return [KEY_ALIASES[key]];
  return manifests.filter((m) => m.implements?.includes(key)).map((m) => m.name);
}

// Where other components expect each component, from the default addresses in their manifests.
const expectedAt = new Map(); // component name -> Map("thing/key" -> { thing, key, by: Set })
const unresolved = [];
for (const m of manifests) {
  for (const [prop, p] of Object.entries(m.properties ?? {})) {
    const defaults = Array.isArray(p.default) ? p.default : [p.default];
    for (const d of defaults) {
      if (!isAddress(d)) continue;
      const targets = resolveKey(d.component);
      if (targets.length === 0) unresolved.push(`${m.name}.${prop} -> ${show(d)}`);
      for (const t of targets) {
        const spot = `${d.thing ?? ""}/${d.component}`;
        if (!expectedAt.has(t)) expectedAt.set(t, new Map());
        const spots = expectedAt.get(t);
        if (!spots.has(spot)) spots.set(spot, { thing: d.thing, key: d.component, by: new Set() });
        spots.get(spot).by.add(m.name);
      }
    }
  }
}
if (unresolved.length) {
  console.error(`generate-docs: default addresses that name no component (add them to KEY_ALIASES):\n  ${unresolved.join("\n  ")}`);
  process.exit(1);
}

/** The key (and Thing) to give a component so that others find it at their default addresses. */
function placement(m) {
  const spots = [...(expectedAt.get(m.name)?.values() ?? [])].sort((a, b) => b.by.size - a.by.size);
  const best = spots[0];
  // Nothing in the catalog looks for it by default: an interface implementation goes under the interface's name.
  if (!best) return { key: m.implements?.[0] ?? m.name, thing: undefined, by: [] };
  return { key: best.key, thing: best.thing, by: [...best.by].sort() };
}

const payloadSig = (payload = {}) => {
  const parts = Object.entries(payload)
    .filter(([k]) => k !== "reply")
    .map(([k, p]) => `${k}${p.required ? "" : "?"}: ${p.type}`);
  if (payload.reply) parts.push(payload.reply.required ? "reply: Reply" : "reply?: Reply");
  return parts.length ? `{ ${parts.join("; ")} }` : "";
};

// ---------------------------------------------------------------- docs/components.md
const GENERATED = "<!-- Generated by tools/generate-docs.mjs from the component manifests. Do not edit by hand: run `npm run docs:generate`. -->";
const summary = [
  "# Vibe Prefab components",
  "",
  GENERATED,
  "",
  `${manifests.length} components. Each line: name, what it does, where to put it (the Thing and key other components look for by default), and platform. Full details for each are in [components/<name>.md](components/); the interfaces are in [interfaces.md](interfaces.md). How to assemble them into an app: [ai-guide.md](ai-guide.md).`,
  "",
  "Import any component as `vibe-prefab/components/<name>/index.js`.",
  "",
  "| Component | What it does | Put it at | Platform |",
  "|---|---|---|---|",
];
for (const m of manifests) {
  const p = placement(m);
  const where = p.thing ? `Thing \`${p.thing}\`, key \`${p.key}\`` : `key \`${p.key}\``;
  summary.push(`| [\`${m.name}\`](components/${m.name}.md) | ${firstSentence(m.description).replace(/\|/g, "\\|")} | ${where} | ${m.platform}${m.implements?.length ? `, implements ${m.implements.join(", ")}` : ""} |`);
}
const tags = new Map();
for (const m of manifests) for (const t of m.tags ?? []) tags.set(t, [...(tags.get(t) ?? []), m.name]);
summary.push("", "## By tag", "", "Find components for a need by its tag.", "");
for (const t of [...tags.keys()].sort()) summary.push(`- **${t}:** ${tags.get(t).map((n) => `\`${n}\``).join(", ")}`);
const interfaceNames = Object.keys(interfaces).sort();
summary.push("", "## By interface", "", "Interchangeable implementations: pick one per platform; they answer the same actions ([interfaces.md](interfaces.md)).", "");
for (const i of interfaceNames) summary.push(`- **${i}:** ${manifests.filter((m) => m.implements?.includes(i)).map((m) => `\`${m.name}\``).join(", ")}`);
summary.push("");

// ---------------------------------------------------------------- docs/components/<name>.md
const NOTATION = [
  "Notation: `prop: type = default`; `action({ field: type; optional?: type })`; `→ { … }` is what an action answers through a reply call (failures answer `{ error }`). `Address` properties name the components this one sends to (**Sends to** lists their defaults). `Handler` properties are events: set one to `{ thing, component, action }`.",
];
const pages = new Map(); // name -> lines
for (const m of manifests) {
  const ref = [];
  pages.set(m.name, ref);
  const p = placement(m);
  const props = Object.entries(m.properties ?? {});
  const addressProps = props.filter(([, q]) => /Address/.test(q.type) && q.type !== "ResolvedAddress");
  const handlerProps = props.filter(([, q]) => /Handler/.test(q.type));
  const plainProps = props.filter(([k]) => !addressProps.some(([a]) => a === k) && !handlerProps.some(([h]) => h === k));
  ref.push(`## ${m.name}`, "", oneLine(m.description), "");
  ref.push("```ts", `import { ${m.class} } from "vibe-prefab/components/${m.name}/index.js";`, `use("${p.key}", ${m.class}, { /* properties */ })${p.thing ? ` // on Thing "${p.thing}"` : ""}`, "```", "");
  const facts = [`platform: ${m.platform}`];
  if (m.implements?.length) facts.push(`implements: ${m.implements.join(", ")}`);
  if (m.lifecycle?.length) facts.push(`lifecycle: ${m.lifecycle.join(", ")}`);
  if (m.tags?.length) facts.push(`tags: ${m.tags.join(", ")}`);
  ref.push(`- ${facts.join(" · ")}`);
  if (p.by.length) ref.push(`- Expected at ${p.thing ? `Thing \`${p.thing}\`, ` : "the same Thing, "}key \`${p.key}\` by: ${p.by.map((n) => `\`${n}\``).join(", ")}`);
  if (addressProps.length) ref.push(`- **Sends to:** ${addressProps.map(([k, q]) => `\`${k}\` → ${isAddress(q.default) ? `\`${at(q.default)}\`` : `\`${short(q.default)}\``}`).join(", ")}`);
  ref.push("");
  if (plainProps.length) {
    ref.push("**Properties**", "");
    for (const [k, q] of plainProps) ref.push(`- \`${k}: ${q.type} = ${short(q.default)}\` — ${oneLine(q.description)}`);
    ref.push("");
  }
  if (addressProps.length) {
    ref.push("**Addresses**", "");
    for (const [k, q] of addressProps) ref.push(`- \`${k}: ${q.type} = ${short(q.default)}\` — ${oneLine(q.description)}`);
    ref.push("");
  }
  if (handlerProps.length) {
    ref.push("**Events** (set to `{ thing, component, action }`; the event payload is sent to that action)", "");
    for (const [k, q] of handlerProps) ref.push(`- \`${k}\` — ${oneLine(q.description)}`);
    ref.push("");
  }
  const actions = Object.entries(m.actions ?? {});
  if (actions.length) {
    ref.push("**Actions**", "");
    for (const [k, a] of actions) {
      const replies = a.replies ? ` → \`{ ${Object.keys(a.replies).join(", ")} }\`` : "";
      ref.push(`- \`${k}(${payloadSig(a.payload)})\`${replies} — ${oneLine(a.description)}`);
    }
    ref.push("");
  }
}

// ---------------------------------------------------------------- docs/interfaces.md
const inter = [
  "# Vibe Prefab interfaces",
  "",
  GENERATED,
  "",
  "An interface is a set of actions that interchangeable components answer. A host entry picks one implementation per platform (for example `ui-dom` in the browser and `ui-memory` in tests); the rest of the program does not change. Every implementation passes the interface's shared conformance tests (`src/interfaces/<name>.testkit.ts`).",
  "",
];
for (const i of interfaceNames) {
  const def = interfaces[i];
  const impls = manifests.filter((m) => m.implements?.includes(i)).map((m) => `\`${m.name}\``);
  inter.push(`## ${i}`, "", oneLine(def.description), "", `- Implementations: ${impls.join(", ")}`, "");
  for (const [k, a] of Object.entries(def.actions)) {
    const replies = a.replies ? ` → \`{ ${Object.keys(a.replies).join(", ")} }\`` : "";
    inter.push(`- \`${k}(${payloadSig(a.payload)})\`${replies} — ${oneLine(a.description)}`);
  }
  inter.push("");
}

const guide = await readFile(join(root, "docs/ai-guide.md"), "utf8");
const strip = (s) => s.split("\n").filter((l) => l !== GENERATED).join("\n");
const page = (name, lines) =>
  [`# ${name}`, "", GENERATED, "", ...lines.slice(2), `See also: [all components](../components.md) · [interfaces](../interfaces.md) · [how to build an app](../ai-guide.md) · ${NOTATION[0]}`, ""].join("\n");
const full = [
  "# Vibe Prefab: everything an AI needs in one file",
  "",
  "Generated by tools/generate-docs.mjs: docs/ai-guide.md, docs/components.md, docs/interfaces.md, and every docs/components/<name>.md, in that order. Links are relative to the docs/ folder.",
  "",
  guide.trimEnd(),
  "",
  strip(summary.join("\n")).trimEnd(),
  "",
  strip(inter.join("\n")).trimEnd(),
  "",
  "# Component reference",
  "",
  NOTATION[0],
  "",
  ...manifests.map((m) => pages.get(m.name).join("\n").trimEnd()),
  "",
].join("\n");

const outputs = {
  "docs/components.md": summary.join("\n"),
  ...Object.fromEntries(manifests.map((m) => [`docs/components/${m.name}.md`, page(m.name, pages.get(m.name))])),
  "docs/interfaces.md": inter.join("\n"),
  "llms-full.txt": full,
};
const stale = [];
await mkdir(join(root, "docs/components"), { recursive: true });
for (const file of await readdir(join(root, "docs/components"))) {
  if (outputs[`docs/components/${file}`] !== undefined) continue;
  if (check) stale.push(`docs/components/${file} (no such component)`);
  else await rm(join(root, "docs/components", file));
}
for (const [file, text] of Object.entries(outputs)) {
  const path = join(root, file);
  const current = await readFile(path, "utf8").catch(() => null);
  if (current === text) continue;
  if (check) stale.push(file);
  else await writeFile(path, text);
}
if (stale.length) {
  console.error(`generate-docs: out of date: ${stale.join(", ")}. Run \`npm run docs:generate\` and commit the result.`);
  process.exit(1);
}
console.log(check ? "docs are up to date" : `docs: ${manifests.length} components, ${interfaceNames.length} interfaces`);
