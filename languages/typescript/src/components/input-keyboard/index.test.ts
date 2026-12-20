// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runInputConformance } from "../../interfaces/input.testkit.js";
import { InputKeyboard } from "./index.js";

const key = (type: "keydown" | "keyup", code: string, repeat = false) => Object.assign(new Event(type, { cancelable: true }), { code, repeat });

runInputConformance("input-keyboard", InputKeyboard, () => ({ target: new EventTarget() }));

function setup() {
  const target = new EventTarget();
  const t = createTestProgram([{ id: "i", components: [{ key: "input", type: InputKeyboard, props: { target } }] }]);
  let n = 0;
  const read = async () => {
    t.program.tick(1 / 60);
    const name = `r${n++}`;
    await t.request({ thing: "i", component: "input" }, "read", { reply: t.replyTo(name) });
    return t.payloads(name)[0]?.controls as { move: { x: number; y: number }; fire: boolean; start: boolean; pause: boolean };
  };
  return { t, target, read };
}

test("input-keyboard: arrows and WASD move; diagonals are normalized; opposite keys cancel", async () => {
  const { target, read } = setup();
  await read();
  target.dispatchEvent(key("keydown", "ArrowRight"));
  assert.deepEqual((await read()).move, { x: 1, y: 0 });
  target.dispatchEvent(key("keydown", "KeyW"));
  const { move } = await read();
  assert.ok(Math.abs(move.x - Math.SQRT1_2) < 1e-12 && Math.abs(move.y - Math.SQRT1_2) < 1e-12);
  target.dispatchEvent(key("keydown", "ArrowLeft"));
  assert.equal((await read()).move.x, 0);
});

test("input-keyboard: fire is held; start and pause show once per press", async () => {
  const { target, read } = setup();
  await read();
  target.dispatchEvent(key("keydown", "Space"));
  target.dispatchEvent(key("keydown", "Enter"));
  target.dispatchEvent(key("keydown", "KeyP"));
  assert.deepEqual(await read(), { move: { x: 0, y: 0 }, fire: true, start: true, pause: true });
  target.dispatchEvent(key("keydown", "Enter", true));
  assert.deepEqual(await read(), { move: { x: 0, y: 0 }, fire: true, start: false, pause: false });
});

test("input-keyboard: game keys do not scroll the page; blur releases keys; destroy stops listening", async () => {
  const { t, target, read } = setup();
  await read();
  const space = key("keydown", "Space");
  const tab = key("keydown", "Tab");
  target.dispatchEvent(space);
  target.dispatchEvent(tab);
  assert.equal(space.defaultPrevented, true);
  assert.equal(tab.defaultPrevented, false);
  target.dispatchEvent(new Event("blur"));
  assert.equal((await read()).fire, false);
  t.program.end();
  const after = key("keydown", "Space");
  target.dispatchEvent(after);
  assert.equal(after.defaultPrevented, false);
});
