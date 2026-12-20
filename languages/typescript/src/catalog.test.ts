// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component } from "./framework/component.js";
import { checkComponent, type ComponentManifest, validateManifest } from "./schema.js";
import { validateCatalog } from "./validate-catalog.js";

test("every catalog component matches its manifest", () => {
  assert.deepEqual(validateCatalog(), []);
});

class Sample extends Component {
  speed = 1;
  hidden = 2;
  update(): void {}
  go(): void {}
  helper(): void {}
}

const manifest: ComponentManifest = {
  name: "sample",
  class: "Sample",
  version: "0.1.0",
  language: "typescript",
  description: "A sample.",
  platform: "any",
  properties: { speed: { type: "number", description: "Speed.", default: 2 }, ghost: { type: "number", description: "Not a field." } },
  actions: { go: { description: "Go." }, fly: { description: "Not a method." } },
  lifecycle: ["start"],
};

test("the checker finds every way a class and its manifest can disagree", () => {
  const problems = checkComponent(Sample, manifest).join("\n");
  assert.match(problems, /property "hidden" is missing from the manifest/);
  assert.match(problems, /manifest property "ghost" is not a field/);
  assert.match(problems, /"speed" defaults to 1 but the manifest says 2/);
  assert.match(problems, /public method "helper" is not a listed action/);
  assert.match(problems, /manifest action "fly" is not a method/);
  assert.match(problems, /lifecycle is \[start\] but the class implements \[update\]/);
});

test("manifests must use known interfaces, valid names, and no reserved action names", () => {
  const bad = { ...manifest, name: "Bad Name", platform: "mars", implements: ["teleporter"], actions: { send: { description: "x" } } };
  const problems = validateManifest(bad, { interfaceNames: ["storage"] }).join("\n");
  assert.match(problems, /name must be lowercase kebab-case/);
  assert.match(problems, /platform must be/);
  assert.match(problems, /unknown interface "teleporter"/);
  assert.match(problems, /actions.send uses a reserved name/);
});
