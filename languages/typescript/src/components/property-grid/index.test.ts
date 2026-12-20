// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { type Field, PropertyGrid } from "./index.js";

const fields: Field[] = [
  { name: "transform", type: "header", label: "Transform", action: "Remove" },
  { name: "transform.position", type: "vec3", value: [1, 2, 3] },
  { name: "mesh.color", type: "color", value: "#ff0000" },
  { name: "mesh.shape", type: "enum", options: ["box", "sphere"], value: "box" },
  { name: "mesh.visible", type: "boolean", value: true },
  { name: "mesh.size", type: "number", value: 1 },
  { name: "mesh.name", type: "string", value: "a" },
  { name: "mesh.data", type: "json", value: { a: 1 } },
];

const setup = () => controlHarness(UiMemory, [{ id: "pg", components: [{ key: "grid", type: PropertyGrid, props: { fields, onChange: PROBE_HANDLER, onAction: PROBE_HANDLER } }] }]);

test("property-grid: draws one editor per row that fits its kind", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  const rows = (await h.inspect("pg"))?.nodes ?? [];
  assert.equal(rows.length, fields.length);
  const json = JSON.stringify(rows);
  for (const want of ['"type":"color"', '"type":"checkbox"', '"tag":"select"', '"data-axis":"2"', '"tag":"textarea"', '"data-action":"Remove"']) assert.ok(json.includes(want), want);
});

test("property-grid: changes come back parsed for their kind; invalid text is not sent", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.dispatch("pg", "change", { data: { name: "transform.position", axis: "1" }, value: "5" });
  await h.dispatch("pg", "change", { data: { name: "mesh.visible" }, checked: false });
  await h.dispatch("pg", "change", { data: { name: "mesh.size" }, value: "2.5" });
  await h.dispatch("pg", "change", { data: { name: "mesh.size" }, value: "abc" });
  await h.dispatch("pg", "change", { data: { name: "mesh.data" }, value: '{"b":[1]}' });
  await h.dispatch("pg", "change", { data: { name: "mesh.data" }, value: "{oops" });
  await h.dispatch("pg", "change", { data: { name: "mesh.shape" }, value: "sphere" });
  await h.dispatch("pg", "click", { data: { action: "Remove", field: "transform" } });
  assert.deepEqual(h.handled("onChange"), [
    { sender: "pg", name: "transform.position", value: [1, 5, 3] },
    { sender: "pg", name: "mesh.visible", value: false },
    { sender: "pg", name: "mesh.size", value: 2.5 },
    { sender: "pg", name: "mesh.data", value: { b: [1] } },
    { sender: "pg", name: "mesh.shape", value: "sphere" },
  ]);
  assert.deepEqual(h.handled("onAction"), [{ sender: "pg", name: "transform", action: "Remove" }]);
});

test("property-grid: setValue and setFields redraw without firing", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.call("pg", "grid", "setValue", { name: "mesh.name", value: "renamed" });
  assert.ok(JSON.stringify((await h.inspect("pg"))?.nodes).includes('"value":"renamed"'));
  await h.call("pg", "grid", "setFields", { fields: [{ name: "only", type: "string", value: "x" }] });
  assert.equal((await h.inspect("pg"))?.nodes.length, 1);
  assert.equal(h.handled("onChange").length, 0);
});

test("property-grid: address and handler rows pick Things, components, and actions from lists", async () => {
  const targets = [
    { thing: "", components: [{ key: "transform", actions: ["setPosition"] }] },
    { thing: "Title", components: [{ key: "control", actions: ["setVisible"] }, { key: "label", actions: ["setCaption", "setStyle"] }] },
  ];
  const h = controlHarness(UiMemory, [
    {
      id: "pg",
      components: [
        {
          key: "grid",
          type: PropertyGrid,
          props: {
            fields: [
              { name: "a.target", type: "address", targets, value: null },
              { name: "b.onClick", type: "handler", targets, value: { thing: "Title", component: "label", action: "setCaption" } },
            ],
            onChange: PROBE_HANDLER,
          },
        },
      ],
    },
  ]);
  await h.t.program.whenIdle();
  const json = JSON.stringify((await h.inspect("pg"))?.nodes);
  assert.match(json, /"text":"\(this Thing\)"/);
  assert.match(json, /"value":"setCaption","selected":""/);
  await h.dispatch("pg", "change", { data: { name: "a.target", part: "thing" }, value: "" });
  await h.dispatch("pg", "change", { data: { name: "a.target", part: "thing" }, value: "Title" });
  await h.dispatch("pg", "change", { data: { name: "a.target", part: "component" }, value: "label" });
  await h.dispatch("pg", "change", { data: { name: "b.onClick", part: "component" }, value: "control" });
  await h.dispatch("pg", "change", { data: { name: "b.onClick", part: "payload" }, value: '{"visible":false}' });
  await h.dispatch("pg", "change", { data: { name: "b.onClick", part: "payload" }, value: "[1]" });
  await h.dispatch("pg", "change", { data: { name: "a.target", part: "thing" }, value: "*none*" });
  assert.deepEqual(
    h.handled("onChange").map((p) => p.value),
    [
      { component: "transform" },
      { thing: "Title", component: "control" },
      { thing: "Title", component: "label" },
      { thing: "Title", component: "control", action: "setVisible" },
      { thing: "Title", component: "control", action: "setVisible", payload: { visible: false } },
      null,
    ],
  );
});

test("property-grid: a header's arrow folds its rows; headers carry several buttons; modified rows stand out", async () => {
  const h = controlHarness(UiMemory, [
    {
      id: "pg",
      components: [{ key: "grid", type: PropertyGrid, props: { fields: [{ name: "t", type: "header", actions: ["Reset", "Remove"] }, { name: "t.x", type: "number", value: 2, modified: true }, { name: "u", type: "header" }, { name: "u.y", type: "number", value: 0 }], onAction: PROBE_HANDLER } }],
    },
  ]);
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("pg"))?.nodes.length, 4);
  assert.match(JSON.stringify((await h.inspect("pg"))?.nodes), /"text":"t.x","attrs":{"title":"t.x","style":"[^"]*font-weight:600"/);
  await h.dispatch("pg", "click", { data: { fold: "", field: "t" } });
  assert.equal((await h.inspect("pg"))?.nodes.length, 3);
  await h.dispatch("pg", "click", { data: { action: "Reset", field: "t" } });
  assert.deepEqual(h.handled("onAction"), [{ sender: "pg", name: "t", action: "Reset" }]);
});

test("property-grid: something dropped on a row is reported with the row's name", async () => {
  const h = controlHarness(UiMemory, [{ id: "g", components: [{ key: "grid", type: PropertyGrid, props: { fields: [{ name: "texture", type: "string", value: "" }], onDrop: PROBE_HANDLER } }] }]);
  await h.t.program.whenIdle();
  assert.match(JSON.stringify((await h.inspect("g"))?.nodes), /"data-drop":"texture"/);
  await h.dispatch("g", "drop", { data: { drop: "texture" } });
  assert.deepEqual(h.handled("onDrop"), [{ sender: "g", name: "texture" }]);
});
