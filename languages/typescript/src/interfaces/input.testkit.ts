// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram } from "../framework/testing.js";
import type { Controls } from "./input.js";

export function assertValidControls(controls: Controls): void {
  for (const flag of [controls.fire, controls.start, controls.pause]) assert.equal(typeof flag, "boolean");
  for (const axis of [controls.move.x, controls.move.y]) assert.ok(Number.isFinite(axis) && axis >= -1 && axis <= 1);
  assert.ok(Math.hypot(controls.move.x, controls.move.y) <= 1 + 1e-9);
}

/** Shared conformance tests for the input interface. `props` gives an input with no activity. */
export function runInputConformance(name: string, type: ComponentClass, props: () => Record<string, unknown>): void {
  const setup = () => createTestProgram([{ id: "input", components: [{ key: "input", type, props: props() }] }]);

  test(`${name}: reads idle controls when nothing happens`, async () => {
    const t = setup();
    t.program.tick(1 / 60);
    await t.request({ thing: "input", component: "input" }, "read", { reply: t.replyTo("controls") });
    assert.deepEqual(t.payloads("controls"), [{ controls: { move: { x: 0, y: 0 }, fire: false, start: false, pause: false } }]);
  });

  test(`${name}: every read in one tick gets the same valid snapshot`, async () => {
    const t = setup();
    t.program.tick(1 / 60);
    t.program.send({ thing: "input", component: "input" }, "read", { reply: t.replyTo("a") });
    t.program.send({ thing: "input", component: "input" }, "read", { reply: t.replyTo("b") });
    await t.program.whenIdle();
    const [a, b] = [t.payloads("a")[0]?.controls as Controls, t.payloads("b")[0]?.controls as Controls];
    assertValidControls(a);
    assert.deepEqual(a, b);
    assert.deepEqual(t.errors, []);
  });
}
