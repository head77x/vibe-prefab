// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { Grid } from "./index.js";

type N = { tag: string; text?: string; attrs?: Record<string, string>; children?: N[] };
const cells = (nodes: N[] = []) => (nodes[0]?.children?.find((c) => c.tag === "tbody")?.children ?? []).map((tr) => (tr.children ?? []).map((td) => td.text ?? (td.children?.[0]?.tag === "input" ? "<edit>" : "")));
const setup = (props: Record<string, unknown> = {}) =>
  controlHarness(UiMemory, [{ id: "g", components: [{ key: "grid", type: Grid, props: { columns: ["Name", "Year"], rows: [["Delphi", "1995"], ["C++Builder", "1997"], ["Kylix", "2001"]], onSelectCell: PROBE_HANDLER, onSetEditText: PROBE_HANDLER, ...props } }] }]);

test("grid: shows a header and cells; selects with clicks and arrows", async () => {
  const h = setup();
  await h.t.program.whenIdle();
  const nodes = (await h.inspect("g"))?.nodes as N[];
  assert.deepEqual(nodes[0]?.children?.[0]?.children?.[0]?.children?.map((th) => th.text), ["Name", "Year"]);
  assert.deepEqual(cells(nodes), [["Delphi", "1995"], ["C++Builder", "1997"], ["Kylix", "2001"]]);
  await h.dispatch("g", "click", { data: { row: "1", col: "0" } });
  await h.dispatch("g", "keydown", { key: "ArrowRight" });
  assert.deepEqual(h.handled("onSelectCell"), [{ sender: "g", row: 1, col: 0, value: "C++Builder" }, { sender: "g", row: 1, col: 1, value: "1997" }]);
});

test("grid: sortable headers sort as numbers or text (TListView report)", async () => {
  const h = setup({ sortable: true });
  await h.t.program.whenIdle();
  await h.dispatch("g", "click", { data: { row: "-1", col: "1" } });
  await h.dispatch("g", "click", { data: { row: "-1", col: "1" } });
  assert.deepEqual(cells((await h.inspect("g"))?.nodes as N[]).map((r) => r[1]), ["2001", "1997", "1995"]);
  await h.call("g", "grid", "sortBy", { col: 0 });
  assert.deepEqual(cells((await h.inspect("g"))?.nodes as N[]).map((r) => r[0]), ["C++Builder", "Delphi", "Kylix"]);
});

test("grid: editable cells are edited on double-click and committed on change", async () => {
  const h = setup({ editable: true });
  await h.t.program.whenIdle();
  await h.dispatch("g", "dblclick", { data: { row: "2", col: "1" } });
  assert.equal(cells((await h.inspect("g"))?.nodes as N[])[2]?.[1], "<edit>");
  await h.dispatch("g", "change", { value: "2002" });
  assert.deepEqual(h.handled("onSetEditText"), [{ sender: "g", row: 2, col: 1, value: "2002" }]);
  await h.call("g", "grid", "addRow", { cells: ["RAD Studio", "2009"] });
  await h.call("g", "grid", "deleteRow", { row: 0 });
  await h.call("g", "grid", "getRows", { reply: h.t.replyTo("rows") });
  assert.deepEqual(h.handled("rows")[0]?.rows, [["C++Builder", "1997"], ["Kylix", "2002"], ["RAD Studio", "2009"]]);
  await h.call("g", "grid", "getCell", { row: 1, col: 0, reply: h.t.replyTo("cell") });
  assert.deepEqual(h.handled("cell")[0], { row: 1, col: 0, value: "Kylix" });
});
