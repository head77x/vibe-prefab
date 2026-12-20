// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComponentClass } from "../framework/component.js";
import { createTestProgram, PROBE } from "../framework/testing.js";
import type { StageState } from "./stage.js";

const S = { thing: "stage", component: "stage" };

/** Shared conformance tests for the stage interface. `props` gives a fresh stage; the suite adds `listeners: [probe]`. */
export function runStageConformance(name: string, type: ComponentClass, props: () => Record<string, unknown>): void {
  const setup = () => {
    const t = createTestProgram([{ id: "stage", components: [{ key: "stage", type, props: { ...props(), listeners: [PROBE] } }] }]);
    const state = async () => {
      const before = t.received.length;
      await t.request(S, "get", { reply: t.replyTo("state") });
      return t.received.slice(before).find((r) => r.action === "state")?.payload as StageState;
    };
    return { t, state };
  };

  test(`${name}: starts flat and empty`, async () => {
    const { state } = setup();
    assert.deepEqual(await state(), { mode: "flat", effectiveMode: "flat", panels: [], focus: null });
  });

  test(`${name}: place adds panels in order, fills missing pose fields, and moves a panel placed again`, async () => {
    const { t, state } = setup();
    t.program.send(S, "place", { id: "a", pose: { x: 10 } });
    t.program.send(S, "place", { id: "b", pose: { x: 1, y: 2, z: 3, yaw: 45, pitch: -10 } });
    t.program.send(S, "place", { id: "a", pose: { x: 99, z: -5 } });
    await t.program.whenIdle();
    assert.deepEqual((await state()).panels, [
      { id: "a", pose: { x: 99, y: 0, z: -5, yaw: 0, pitch: 0 } },
      { id: "b", pose: { x: 1, y: 2, z: 3, yaw: 45, pitch: -10 } },
    ]);
  });

  test(`${name}: remove drops a panel and clears its focus`, async () => {
    const { t, state } = setup();
    t.program.send(S, "place", { id: "a" });
    t.program.send(S, "place", { id: "b" });
    t.program.send(S, "focus", { id: "a" });
    t.program.send(S, "remove", { id: "a" });
    await t.program.whenIdle();
    const s = await state();
    assert.deepEqual(s.panels.map((p) => p.id), ["b"]);
    assert.equal(s.focus, null);
  });

  test(`${name}: setView records the chosen view; focus tells listeners`, async () => {
    const { t, state } = setup();
    t.program.send(S, "place", { id: "a" });
    t.program.send(S, "setView", { mode: "orbit" });
    t.program.send(S, "focus", { id: "a" });
    await t.program.whenIdle();
    const s = await state();
    assert.equal(s.mode, "orbit");
    assert.ok(["orbit", "flat"].includes(s.effectiveMode));
    assert.equal(s.focus, "a");
    assert.deepEqual(t.payloads("onFocus").at(-1), { id: "a" });
    t.program.send(S, "focus", {});
    await t.program.whenIdle();
    assert.equal((await state()).focus, null);
  });

  test(`${name}: invalid views, poses, and unknown panels raise TypeErrors`, async () => {
    const { t } = setup();
    t.program.send(S, "setView", { mode: "fisheye" });
    t.program.send(S, "place", { id: "", pose: {} });
    t.program.send(S, "place", { id: "x", pose: { x: Number.NaN } });
    t.program.send(S, "focus", { id: "nobody" });
    await t.program.whenIdle();
    assert.equal(t.errors.length, 4);
    assert.ok(t.errors.every((e) => e instanceof TypeError));
  });
}
