// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { Component, type Reply } from "./component.js";
import { Program, use } from "./program.js";
import { createTestProgram, PROBE } from "./testing.js";

const log: string[] = [];

class Counter extends Component {
  count = 0;
  step = 1;
  start() {
    log.push(`start ${this.thingId}/${this.componentKey}`);
  }
  update(dt: number) {
    log.push(`update ${this.thingId} ${dt}`);
  }
  destroy() {
    log.push(`destroy ${this.thingId}`);
  }
  add(payload: { amount?: number }) {
    this.count += payload.amount ?? this.step;
  }
  get(payload: { reply?: Reply }) {
    this.reply(payload.reply, { count: this.count });
  }
}

class Pinger extends Component {
  target = "";
  start() {
    this.send({ thing: this.target, component: "counter" }, "add", { amount: 5 });
    this.send({ thing: this.target, component: "counter" }, "get", { reply: this.replyTo("onCount", { asked: "pinger" }) });
  }
  onCount(payload: { count: number; context: unknown }) {
    this.send(PROBE, "pinged", payload);
  }
}

test("properties come from the spec; unknown properties are rejected", () => {
  const program = new Program();
  assert.throws(() => program.addThing({ components: [{ key: "c", type: Counter, props: { nope: 1 } }] }), /has no property "nope"/);
  program.addThing({ id: "a", components: [use("counter", Counter, { step: 3 })] });
  assert.deepEqual(program.thingIds(), ["a"]);
});

test("lifecycle: start before the first update, update every tick with scaled dt, destroy on the way out", async () => {
  log.length = 0;
  const program = new Program();
  program.addThing({ id: "a", components: [use("counter", Counter)] });
  program.tick(0.5);
  program.tick(0.25);
  program.end();
  assert.deepEqual(log, ["start a/counter", "update a 0.5", "update a 0.25", "destroy a"]);
});

test("components talk only through queued messages, and answers come back by reply", async () => {
  const t = createTestProgram([
    { id: "a", components: [use("counter", Counter)] },
    { id: "b", components: [use("pinger", Pinger, { target: "a" })] },
  ]);
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("pinged"), [{ count: 5, context: { asked: "pinger" } }]);
  assert.deepEqual(t.errors, []);
});

test("messages are delivered first in, first out", async () => {
  const t = createTestProgram([{ id: "a", components: [use("counter", Counter)] }]);
  const counter = { thing: "a", component: "counter" };
  t.program.send(counter, "add", { amount: 1 });
  t.program.send(counter, "get", { reply: t.replyTo("first") });
  t.program.send(counter, "add", { amount: 10 });
  t.program.send(counter, "get", { reply: t.replyTo("second") });
  await t.program.whenIdle();
  assert.deepEqual(t.payloads("first"), [{ count: 1 }]);
  assert.deepEqual(t.payloads("second"), [{ count: 11 }]);
});

class Shouter extends Component {
  shout() {
    this.broadcast("hear", { from: this.componentKey });
  }
}
class Ear extends Component {
  heard = 0;
  hear() {
    this.heard++;
    this.send(PROBE, "earHeard", { key: this.componentKey });
  }
}

test("broadcast reaches every component on the Thing that has the action", async () => {
  const t = createTestProgram([{ id: "a", components: [use("shouter", Shouter), use("left", Ear), use("right", Ear)] }]);
  await t.request({ thing: "a", component: "shouter" }, "shout");
  assert.deepEqual(t.payloads("earHeard"), [{ key: "left" }, { key: "right" }]);
});

test("reserved names, missing actions, and missing targets are reported, never run", async () => {
  const t = createTestProgram([{ id: "a", components: [use("counter", Counter)] }]);
  await t.request({ thing: "a", component: "counter" }, "start");
  await t.request({ thing: "a", component: "counter" }, "explode");
  await t.request({ thing: "gone", component: "counter" }, "add");
  await t.request({ thing: "a", component: "missing" }, "add");
  assert.equal(t.errors.length, 2);
  assert.equal(t.undelivered.length, 2);
});

class Spawner extends Component {
  go() {
    this.spawn("ball", { overrides: { counter: { step: 7 } } });
    this.spawn("ball", { id: "named" });
  }
}

test("spawn creates Things from prefabs with overrides; destroy runs hooks at the end of the step", async () => {
  log.length = 0;
  const t = createTestProgram([{ id: "maker", components: [use("spawner", Spawner)] }]);
  t.program.registerPrefab("ball", { tags: ["ball"], components: [use("counter", Counter, { step: 2 })] });
  await t.request({ thing: "maker", component: "spawner" }, "go");
  assert.deepEqual(t.program.thingIds().slice(-2).map((id) => id.replace(/\d+$/, "#")), ["ball-#", "named"]);
  const spawned = t.program.thingIds().at(-2) as string;
  await t.request({ thing: spawned, component: "counter" }, "add");
  await t.request({ thing: spawned, component: "counter" }, "get", { reply: t.replyTo("ball") });
  assert.deepEqual(t.payloads("ball"), [{ count: 7 }], "the override replaced the prefab's step");

  class Destroyer extends Component {
    go() {
      this.destroyTagged("ball");
    }
  }
  t.program.addThing({ id: "destroyer", components: [use("d", Destroyer)] });
  await t.request({ thing: "destroyer", component: "d" }, "go");
  assert.ok(!t.program.thingIds().includes("named"));
  assert.ok(log.includes("destroy named"));
});

class Pauser extends Component {
  pause() {
    this.setTimeScale(0);
  }
}

test("time scale 0 pauses time but updates still run", async () => {
  log.length = 0;
  const program = new Program();
  program.addThing({ id: "a", components: [use("counter", Counter), use("pauser", Pauser)] });
  program.tick(1);
  program.send({ thing: "a", component: "pauser" }, "pause");
  await program.whenIdle();
  program.tick(1);
  assert.deepEqual(log.filter((l) => l.startsWith("update")), ["update a 1", "update a 0"]);
});

class Slow extends Component {
  load(payload: { reply?: Reply }) {
    this.defer(
      new Promise<void>((resolve) => setTimeout(resolve, 20)).then(() => {
        this.reply(payload.reply, { loaded: true });
      }),
    );
  }
}

test("whenIdle waits for deferred async work and the replies it sends", async () => {
  const t = createTestProgram([{ id: "s", components: [use("slow", Slow)] }]);
  await t.request({ thing: "s", component: "slow" }, "load", { reply: t.replyTo("done") });
  assert.deepEqual(t.payloads("done"), [{ loaded: true }]);
});

test("Things made from one prefab do not share property arrays", async () => {
  class Bag extends Component {
    items: number[] = [];
    put(payload: { n: number }) {
      this.items.push(payload.n);
    }
    count(payload: { reply?: Reply }) {
      this.reply(payload.reply, { n: this.items.length });
    }
  }
  const t = createTestProgram();
  t.program.registerPrefab("bag", { components: [use("bag", Bag, { items: [1] })] });
  class Maker extends Component {
    go() {
      this.spawn("bag", { id: "b1" });
      this.spawn("bag", { id: "b2" });
    }
  }
  t.program.addThing({ id: "m", components: [use("m", Maker)] });
  await t.request({ thing: "m", component: "m" }, "go");
  await t.request({ thing: "b1", component: "bag" }, "put", { n: 2 });
  await t.request({ thing: "b2", component: "bag" }, "count", { reply: t.replyTo("b2") });
  assert.deepEqual(t.payloads("b2"), [{ n: 1 }]);
});

test("a component used outside a Program explains the mistake", () => {
  const counter = new Counter();
  assert.throws(() => counter.start(), /not attached to a Thing/);
});

test("an action that returns a value (or a promise) is reported: answers must go through reply", async () => {
  class Returner extends Component {
    give(): number {
      return 42;
    }
    async later(): Promise<void> {}
  }
  const t = createTestProgram([{ id: "r", components: [use("r", Returner)] }]);
  await t.request({ thing: "r", component: "r" }, "give");
  await t.request({ thing: "r", component: "r" }, "later");
  assert.equal(t.errors.length, 2);
  assert.match(String(t.errors[0]), /Returner.give returned a value/);
});
