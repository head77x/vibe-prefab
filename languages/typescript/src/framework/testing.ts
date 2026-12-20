// SPDX-License-Identifier: Apache-2.0
import { Component, type Message, type Payload, RESERVED_NAMES, type Reply } from "./component.js";
import { Program, type ThingSpec } from "./program.js";

export type Received = { action: string; payload: Payload };

/**
 * A test component that records every message it receives, whatever the action name.
 * Use it as the target of Replies and listener notifications in tests.
 */
export class Probe extends Component {
  received: Received[] = [];

  constructor() {
    super();
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (typeof prop === "string" && !(prop in target) && !RESERVED_NAMES.has(prop)) {
          return (payload: Payload): void => {
            target.received.push({ action: prop, payload });
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }
}

export const PROBE = { thing: "probe", component: "probe" } as const;

export type TestProgram = {
  program: Program;
  /** Everything the probe received, in order. */
  received: Received[];
  /** Payloads the probe received for one action. */
  payloads(action: string): Payload[];
  /** A Reply that sends an answer to the probe under `action`. */
  replyTo(action: string, context?: unknown): Reply;
  errors: unknown[];
  undelivered: Message[];
  /** Send from the probe and wait until everything settles. */
  request(to: { thing: string; component: string }, action: string, payload?: Payload): Promise<void>;
};

/** A Program for tests with a recording probe Thing, error capture, and helpers. */
export function createTestProgram(things: ThingSpec[] = []): TestProgram {
  const errors: unknown[] = [];
  const undelivered: Message[] = [];
  const received: Received[] = [];
  const program = new Program({ onError: (error) => errors.push(error), onUndelivered: (m) => undelivered.push(m) });
  program.addThing({ id: PROBE.thing, components: [{ key: PROBE.component, type: Probe, props: { received } }] });
  for (const thing of things) program.addThing(thing);
  return {
    program,
    received,
    payloads: (action) => received.filter((r) => r.action === action).map((r) => r.payload),
    replyTo: (action, context) => (context === undefined ? { to: { ...PROBE }, action } : { to: { ...PROBE }, action, context }),
    errors,
    undelivered,
    async request(to, action, payload = {}) {
      program.send(to, action, payload);
      await program.whenIdle();
    },
  };
}
