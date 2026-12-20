// Headless tests for the hello program (ui-memory, no browser). `npm run hello:test` bundles and runs this.
import assert from "node:assert/strict";
import { test } from "node:test";
import { UiMemory } from "vibe-prefab/components/ui-memory/index.js";
import type { ComponentClass, Payload } from "vibe-prefab/framework/component.js";
import { use } from "vibe-prefab/framework/program.js";
import { Probe, type Received } from "vibe-prefab/framework/testing.js";
import { interfaces } from "vibe-prefab/interfaces/index.js";
import { checkComponent, type ComponentManifest } from "vibe-prefab/schema.js";
import { ClickCounter } from "../components/click-counter/index.js";
import clickCounterManifest from "../components/click-counter/component.json" with { type: "json" };
import { createHelloProgram } from "../things.js";

const UI = { thing: "ui", component: "ui" };

test("the app's own components match their manifests", () => {
  assert.deepEqual(checkComponent(ClickCounter as ComponentClass, clickCounterManifest as ComponentManifest, interfaces), []);
});

test("clicking the button counts on the label", async () => {
  const errors: unknown[] = [];
  const answers: Received[] = [];
  const program = createHelloProgram({ ui: use("ui", UiMemory, { width: 800, height: 600 }), program: { onError: (e) => errors.push(e) } });
  program.addThing({ id: "answers", components: [{ key: "probe", type: Probe, props: { received: answers } }] });
  program.tick(0.016);
  await program.whenIdle();
  let n = 0;
  const ask = async (action: string, payload: Payload) => {
    const name = `a${n++}`;
    program.send(UI, action, { ...payload, reply: { to: { thing: "answers", component: "probe" }, action: name } });
    await program.whenIdle();
    return answers.find((a) => a.action === name)?.payload as { element?: { text: string } };
  };
  const title = async () => (await ask("inspect", { id: "title" })).element?.text;

  assert.equal(await title(), "Clicked 0 times");
  program.send(UI, "dispatch", { id: "add", event: "click" });
  await program.whenIdle();
  program.send(UI, "dispatch", { id: "add", event: "click" });
  await program.whenIdle();
  assert.equal(await title(), "Clicked 2 times");
  assert.deepEqual(errors, []);
});
