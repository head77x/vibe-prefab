// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness } from "../../interfaces/ui.testkit.js";
import { ButtonGroup } from "../button-group/index.js";
import { CheckBox } from "../check-box/index.js";
import { Dataset } from "../dataset/index.js";
import { Edit } from "../edit/index.js";
import { Grid } from "../grid/index.js";
import { Label } from "../label/index.js";
import { ListBox } from "../list-box/index.js";
import { RadioGroup } from "../radio-group/index.js";
import { UiMemory } from "../ui-memory/index.js";
import { DataLink, displayValue } from "./index.js";

const DS = { thing: "data", component: "ds" };
const CHANGED = { component: "link", action: "changed" };

function setup() {
  return controlHarness(UiMemory, [
    {
      id: "data",
      components: [
        {
          key: "ds",
          type: Dataset,
          props: {
            fields: [{ name: "id", type: "number", label: "ID", readOnly: true }, { name: "name", type: "string", label: "Name", required: true }, { name: "vip", type: "boolean" }, { name: "size", type: "string" }],
            records: [{ id: 1, name: "Ada", vip: true, size: "S" }, { id: 2, name: "Linus", vip: false, size: "L" }],
          },
        },
      ],
    },
    { id: "nameEdit", components: [{ key: "edit", type: Edit, props: { onChange: CHANGED } }, { key: "link", type: DataLink, props: { dataset: DS, field: "name" } }] },
    { id: "nameText", components: [{ key: "label", type: Label }, { key: "link", type: DataLink, props: { dataset: DS, field: "name", kind: "label" } }] },
    { id: "vipCheck", components: [{ key: "check", type: CheckBox, props: { onClick: CHANGED } }, { key: "link", type: DataLink, props: { dataset: DS, field: "vip", kind: "check" } }] },
    { id: "sizeRadio", components: [{ key: "group", type: RadioGroup, props: { items: ["Small", "Large"], onClick: CHANGED } }, { key: "link", type: DataLink, props: { dataset: DS, field: "size", kind: "radio", values: ["S", "L"] } }] },
    { id: "grid", components: [{ key: "grid", type: Grid, props: { editable: true, rowSelect: true, onSelectCell: CHANGED, onSetEditText: { component: "link", action: "edited" } } }, { key: "link", type: DataLink, props: { dataset: DS, kind: "grid", columns: ["id", "name"] } }] },
    { id: "list", components: [{ key: "list", type: ListBox, props: { onClick: CHANGED } }, { key: "link", type: DataLink, props: { dataset: DS, field: "name", kind: "list" } }] },
    { id: "nav", components: [{ key: "buttons", type: ButtonGroup, props: { onClick: CHANGED } }, { key: "link", type: DataLink, props: { dataset: DS, kind: "navigator" } }] },
  ]);
}

type N = { tag: string; text?: string; attrs?: Record<string, string>; children?: N[] };
const gridRows = (nodes: N[] = []) => (nodes[0]?.children?.find((c) => c.tag === "tbody")?.children ?? []).map((tr) => (tr.children ?? []).map((td) => td.text ?? ""));
const navEnabled = (nodes: N[] = []) => nodes.filter((n) => n.tag === "button" && n.attrs?.disabled === undefined).map((n) => n.attrs?.["data-name"]);

test("data-link: shows the current record in every kind of control", async () => {
  assert.equal(displayValue(null), "");
  assert.equal(displayValue(false), "False");
  const h = setup();
  await h.t.program.whenIdle();
  assert.equal((await h.inspect("nameEdit"))?.value, "Ada");
  assert.equal((await h.inspect("nameText"))?.text, "Ada");
  assert.equal((await h.inspect("vipCheck"))?.checked, true);
  assert.equal(((await h.inspect("sizeRadio"))?.nodes as N[])[1]?.children?.[0]?.children?.[0]?.attrs?.checked, "");
  const grid = (await h.inspect("grid"))?.nodes as N[];
  assert.deepEqual(grid[0]?.children?.[0]?.children?.[0]?.children?.map((th) => th.text), ["ID", "Name"]);
  assert.deepEqual(gridRows(grid), [["1", "Ada"], ["2", "Linus"]]);
  assert.deepEqual((await h.inspect("list"))?.nodes.map((li) => (li.children as N[]).at(-1)?.text), ["Ada", "Linus"]);
  assert.deepEqual(navEnabled((await h.inspect("nav"))?.nodes as N[]), ["next", "last", "append", "delete", "edit", "refresh"]);
});

test("data-link: navigating from a grid, a list, or a navigator moves every linked control", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.dispatch("grid", "click", { data: { row: "1", col: "0" } });
  assert.equal((await h.inspect("nameEdit"))?.value, "Linus");
  assert.equal((await h.inspect("vipCheck"))?.checked, false);
  await h.dispatch("nav", "click", { data: { name: "first" } });
  assert.equal((await h.inspect("nameText"))?.text, "Ada");
  await h.dispatch("list", "click", { data: { index: "1" } });
  assert.equal((await h.inspect("nameText"))?.text, "Linus");
  assert.deepEqual(navEnabled((await h.inspect("nav"))?.nodes as N[]), ["first", "prior", "append", "delete", "edit", "refresh"]);
});

test("data-link: typing edits the field; post saves it and every view follows", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.dispatch("nameEdit", "input", { value: "Ada Lovelace" });
  assert.equal((await h.inspect("nameText"))?.text, "Ada Lovelace");
  assert.deepEqual(navEnabled((await h.inspect("nav"))?.nodes as N[]), ["next", "last", "append", "post", "cancel"]);
  await h.dispatch("vipCheck", "change", { checked: false });
  await h.dispatch("sizeRadio", "change", { data: { index: "1" } });
  await h.dispatch("nav", "click", { data: { name: "post" } });
  await h.call("data", "ds", "getCurrent", { reply: h.t.replyTo("c") });
  assert.deepEqual(h.handled("c")[0]?.current, { id: 1, name: "Ada Lovelace", vip: false, size: "L" });
  assert.deepEqual(gridRows((await h.inspect("grid"))?.nodes as N[])[0], ["1", "Ada Lovelace"]);
});

test("data-link: grid cells edit and post; read-only fields are kept; insert shows a new row", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  await h.dispatch("grid", "dblclick", { data: { row: "1", col: "1" } });
  await h.dispatch("grid", "change", { value: "Torvalds" });
  await h.dispatch("grid", "dblclick", { data: { row: "1", col: "0" } });
  await h.dispatch("grid", "change", { value: "99" });
  assert.deepEqual(gridRows((await h.inspect("grid"))?.nodes as N[]), [["1", "Ada"], ["2", "Torvalds"]]);
  await h.dispatch("nav", "click", { data: { name: "append" } });
  assert.deepEqual(gridRows((await h.inspect("grid"))?.nodes as N[])[2], ["3", ""]);
  await h.dispatch("nameEdit", "input", { value: "Grace" });
  assert.deepEqual(gridRows((await h.inspect("grid"))?.nodes as N[])[2], ["3", "Grace"]);
  await h.dispatch("nav", "click", { data: { name: "post" } });
  assert.deepEqual(gridRows((await h.inspect("grid"))?.nodes as N[]), [["1", "Ada"], ["2", "Torvalds"], ["3", "Grace"]]);
  await h.dispatch("nav", "click", { data: { name: "append" } });
  await h.dispatch("nav", "click", { data: { name: "cancel" } });
  assert.equal(gridRows((await h.inspect("grid"))?.nodes as N[]).length, 3);
});
