// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE, Probe } from "../../framework/testing.js";
import { Health } from "./index.js";

test("hits from listed layers cost hp, invincibility blocks repeat hits, and death destroys the thing", async () => {
  const own: { action: string; payload: Record<string, unknown> }[] = [];
  const t = createTestProgram([
    {
      id: "ship",
      components: [
        { key: "health", type: Health, props: { hp: 2, hurtBy: ["enemy"], invincibleTime: 1, listeners: [PROBE] } },
        { key: "ear", type: Probe, props: { received: own } },
      ],
    },
  ]);
  const H = { thing: "ship", component: "health" };
  await t.request(H, "onHit", { otherLayer: "scenery" });
  await t.request(H, "onHit", { otherLayer: "enemy" });
  await t.request(H, "onHit", { otherLayer: "enemy" });
  assert.deepEqual(t.payloads("onHealth"), [{ thing: "ship", hp: 2 }, { thing: "ship", hp: 1 }], "the second hit landed while invincible");
  t.program.tick(1.1);
  await t.request(H, "damage", { amount: 1 });
  assert.deepEqual(t.payloads("onHealth").at(-1), { thing: "ship", hp: 0 });
  assert.deepEqual(own.map((r) => r.action), ["onDamaged", "onDamaged", "onDeath"]);
  assert.ok(!t.program.thingIds().includes("ship"));
});
