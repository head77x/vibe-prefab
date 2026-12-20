// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { StorageMemory } from "../storage-memory/index.js";
import { ScoreKeeper } from "./index.js";

test("adds, resets, and commits the best score; tells listeners", async () => {
  const t = createTestProgram([{ id: "d", components: [{ key: "score", type: ScoreKeeper, props: { listeners: [PROBE] } }] }]);
  const S = { thing: "d", component: "score" };
  await t.request(S, "add", { points: 100 });
  await t.request(S, "add", { points: 50 });
  await t.request(S, "commit");
  await t.request(S, "reset");
  await t.request(S, "add", { points: 20 });
  await t.request(S, "commit");
  assert.deepEqual(t.payloads("onScore"), [
    { score: 0, best: 0 },
    { score: 100, best: 100 },
    { score: 150, best: 150 },
    { score: 150, best: 150 },
    { score: 0, best: 150 },
    { score: 20, best: 150 },
  ]);
});

test("loads and saves the best score through any storage component", async () => {
  const t = createTestProgram([
    {
      id: "d",
      components: [
        { key: "storage", type: StorageMemory, props: { initial: { best: "4200" } } },
        { key: "score", type: ScoreKeeper, props: { listeners: [PROBE], storage: { component: "storage" } } },
      ],
    },
  ]);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("onScore").at(-1), { score: 0, best: 4200 });
  await t.request({ thing: "d", component: "score" }, "add", { points: 5000 });
  await t.request({ thing: "d", component: "score" }, "commit");
  await t.request({ thing: "d", component: "storage" }, "read", { keys: ["best"], reply: t.replyTo("saved") });
  assert.deepEqual(t.payloads("saved"), [{ entries: [{ key: "best", text: "5000" }] }]);
});
