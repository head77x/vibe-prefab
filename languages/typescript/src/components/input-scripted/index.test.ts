// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runInputConformance } from "../../interfaces/input.testkit.js";
import { InputScripted } from "./index.js";

runInputConformance("input-scripted", InputScripted, () => ({}));

test("input-scripted: replays one frame per tick, then stays idle", async () => {
  const t = createTestProgram([{ id: "i", components: [{ key: "input", type: InputScripted, props: { frames: [{ fire: true }, { move: { x: 5, y: 5 }, start: true }] } }] }]);
  const read = async (name: string) => {
    t.program.tick(1 / 60);
    await t.request({ thing: "i", component: "input" }, "read", { reply: t.replyTo(name) });
    return t.payloads(name)[0]?.controls as { fire: boolean; start: boolean; move: { x: number; y: number } };
  };
  assert.equal((await read("a")).fire, true);
  const b = await read("b");
  assert.equal(b.start, true);
  assert.ok(Math.abs(Math.hypot(b.move.x, b.move.y) - 1) < 1e-12);
  assert.deepEqual(await read("c"), { move: { x: 0, y: 0 }, fire: false, start: false, pause: false });
});
