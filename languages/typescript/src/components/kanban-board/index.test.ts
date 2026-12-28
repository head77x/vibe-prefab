// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { KanbanBoard } from "./index.js";

test("kanban-board: add, move, reorder, and select cards", async () => {
  const h = controlHarness(UiMemory, [
    {
      id: "board",
      components: [
        {
          key: "kanban",
          type: KanbanBoard,
          props: {
            columns: [{ id: "todo", title: "To do", cards: [{ id: "c1", title: "Write", tags: ["docs"], assignee: "Ada", due: "2026-12-30" }] }, { id: "done", title: "Done", cards: [] }],
            onSelect: PROBE_HANDLER,
            onAdd: PROBE_HANDLER,
            onMove: PROBE_HANDLER,
          },
        },
      ],
    },
  ]);
  await h.t.program.whenIdle();
  let seen = await h.inspect("board");
  assert.equal((seen?.nodes?.[0]?.children?.[0] as { text?: string } | undefined)?.text, "To do");
  await h.call("board", "kanban", "addCard", { column: "todo", card: { id: "c2", title: "Review" } });
  await h.call("board", "kanban", "moveCard", { card: "c1", column: "done" });
  await h.call("board", "kanban", "reorder", { card: "c2", index: 0 });
  await h.dispatch("board", "click", { data: { card: "c2" } });
  seen = await h.inspect("board");
  const done = ((seen?.nodes?.[1]?.children?.[1] as { children?: { attrs?: Record<string, string> }[] } | undefined)?.children ?? []);
  assert.equal(done[0]?.attrs?.["data-card"], "c1");
  assert.deepEqual(h.handled("onAdd"), [{ sender: "board", card: "c2", column: "todo" }]);
  assert.equal(h.handled("onMove")[0]?.card, "c1");
  assert.deepEqual(h.handled("onSelect"), [{ sender: "board", card: "c2", column: "todo" }]);
});
