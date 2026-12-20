// SPDX-License-Identifier: Apache-2.0
/*! @license
 * Vibe Prefab: prefabs for vibe coding. https://github.com/head77x/vibe-prefab
 * Copyright 2026 Brandon Chung
 * Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0
 */
/**
 * Component: the smallest building block of a Vibe Prefab program.
 *
 * - Properties are the component's public fields (plain variables with defaults).
 * - Actions are its public methods. Other components can only reach them by sending a message;
 *   actions never return values to other components (rule: no return across components).
 * - `start`, `update`, and `destroy` are reserved lifecycle hooks the Program calls automatically.
 * - Internal state uses `#private` fields, so it never shows up as a property.
 *
 * See ARCHITECTURE.md at the repository root for the full conventions.
 */

/** Where a message goes. Without `thing`, it goes to a component on the sender's own Thing. */
export type Address = { thing?: string; component: string };

/** A fully resolved address. `component: "*"` means every component on the Thing that has the action. */
export type ResolvedAddress = { thing: string; component: string };

/**
 * Where an answer should be sent. A component that asks for a value passes a Reply;
 * the answering component calls `this.reply(reply, payload)`, which sends `payload`
 * (plus `context`, when the Reply carried one) to `to.action`.
 */
export type Reply = { to: ResolvedAddress; action: string; context?: unknown };

export type Payload = Record<string, unknown>;

export type Message = { to: ResolvedAddress; action: string; payload: Payload; from?: ResolvedAddress };

export type SpawnOptions = {
  /** Id for the new Thing. Defaults to `<prefab>-<n>`. */
  id?: string;
  /** Property overrides per component key, such as `{ transform: { x: 1, y: 2 } }`. */
  overrides?: Record<string, Record<string, unknown>>;
};

/** What a component may ask of the Program that runs it. */
export interface Runtime {
  enqueue(message: Message): void;
  spawn(prefab: string, options?: SpawnOptions): void;
  destroyThing(id: string): void;
  destroyTagged(tag: string): void;
  setTimeScale(scale: number): void;
  defer(work: Promise<unknown>): void;
}

/** Lifecycle hooks and the Component base methods; none of these can be called as actions. */
export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  "constructor",
  "start",
  "update",
  "destroy",
  "thingId",
  "componentKey",
  "send",
  "broadcast",
  "reply",
  "replyTo",
  "spawn",
  "destroyThing",
  "destroyTagged",
  "setTimeScale",
  "defer",
]);

type Binding = { runtime: Runtime; thing: string; key: string };
const bindings = new WeakMap<object, Binding>();

/** @internal Called by Program when it creates a component. */
export function bindComponent(component: Component, binding: Binding): void {
  bindings.set(component, binding);
}

function bound(component: Component): Binding {
  const binding = bindings.get(component);
  if (!binding) {
    throw new Error(`${component.constructor.name} is not attached to a Thing. Create components through a Program.`);
  }
  return binding;
}

export abstract class Component {
  /** Called once, before the first update and before the first message is delivered. */
  start?(): void;
  /** Called every Program tick with the scaled elapsed time in seconds. */
  update?(dt: number): void;
  /** Called once when the Thing is destroyed or the Program ends. */
  destroy?(): void;

  /** Id of the Thing this component belongs to. */
  protected get thingId(): string {
    return bound(this).thing;
  }

  /** This component's key on its Thing. */
  protected get componentKey(): string {
    return bound(this).key;
  }

  /** Ask another component to run one of its actions. The message is queued and delivered in order. */
  protected send(to: Address, action: string, payload: Payload = {}): void {
    const b = bound(this);
    b.runtime.enqueue({
      to: { thing: to.thing ?? b.thing, component: to.component },
      action,
      payload,
      from: { thing: b.thing, component: b.key },
    });
  }

  /** Send to every component on this component's own Thing that has the action (like Unity's SendMessage). */
  protected broadcast(action: string, payload: Payload = {}): void {
    this.send({ component: "*" }, action, payload);
  }

  /** A Reply that brings an answer back to one of this component's own actions. */
  protected replyTo(action: string, context?: unknown): Reply {
    const b = bound(this);
    return context === undefined ? { to: { thing: b.thing, component: b.key }, action } : { to: { thing: b.thing, component: b.key }, action, context };
  }

  /** Answer a request. Does nothing when the request carried no Reply. */
  protected reply(reply: Reply | undefined, payload: Payload = {}): void {
    if (!reply) return;
    const b = bound(this);
    b.runtime.enqueue({
      to: reply.to,
      action: reply.action,
      payload: reply.context === undefined ? payload : { ...payload, context: reply.context },
      from: { thing: b.thing, component: b.key },
    });
  }

  /** Create a new Thing from a registered prefab. It starts before its first update. */
  protected spawn(prefab: string, options?: SpawnOptions): void {
    bound(this).runtime.spawn(prefab, options);
  }

  /** Destroy a Thing (this component's own Thing by default) at the end of the current step. */
  protected destroyThing(thingId?: string): void {
    const b = bound(this);
    b.runtime.destroyThing(thingId ?? b.thing);
  }

  /** Destroy every Thing that has the tag, at the end of the current step. */
  protected destroyTagged(tag: string): void {
    bound(this).runtime.destroyTagged(tag);
  }

  /** Scale the dt every update receives. 0 pauses time; updates still run. */
  protected setTimeScale(scale: number): void {
    bound(this).runtime.setTimeScale(scale);
  }

  /** Tell the Program about asynchronous work (file or database I/O) so `whenIdle()` waits for it. */
  protected defer(work: Promise<unknown>): void {
    bound(this).runtime.defer(work);
  }
}

export type ComponentClass<C extends Component = Component> = new () => C;

/** The settable properties of a component: its public, non-function fields. */
export type PropsOf<C> = {
  [K in keyof C as C[K] extends (...args: never[]) => unknown ? never : K extends keyof Component ? never : K]?: C[K];
};
