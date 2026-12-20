// SPDX-License-Identifier: Apache-2.0
import {
  bindComponent,
  type Component,
  type ComponentClass,
  type Message,
  type Payload,
  type PropsOf,
  RESERVED_NAMES,
  type ResolvedAddress,
  type Runtime,
  type SpawnOptions,
} from "./component.js";

/** One component on a Thing: its key, its class, and its starting properties. */
export type ComponentSpec = { key: string; type: ComponentClass; props?: Record<string, unknown> };

/** A Thing: a named set of components (like a Unity GameObject). Also used as a prefab. */
export type ThingSpec = { id?: string; tags?: string[]; components: ComponentSpec[] };

/** Typed helper for a ComponentSpec, so property names and types are checked. */
export function use<C extends Component>(key: string, type: ComponentClass<C>, props?: PropsOf<C>): ComponentSpec {
  return { key, type, props: props as Record<string, unknown> | undefined };
}

export type ProgramOptions = {
  /** An action, hook, or deferred work threw. Defaults to console.error. */
  onError?: (error: unknown, message?: Message) => void;
  /** A message whose Thing or component does not exist (for example, it was destroyed). Defaults to ignoring it. */
  onUndelivered?: (message: Message) => void;
  /** Messages delivered per step before the rest wait for the next step. Defaults to 100000. */
  maxMessagesPerStep?: number;
};

type Entry = { key: string; instance: Component; started: boolean };
type ThingRecord = { id: string; tags: Set<string>; components: Map<string, Entry>; destroying: boolean };

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/** Copy arrays and plain objects so Things made from one prefab never share property data. Other objects are kept by reference. */
function copyData<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copyData) as T;
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copyData(v)])) as T;
  return value;
}

/**
 * Program: a set of Things that run together.
 *
 * - Messages between components go through one FIFO queue.
 * - `tick(dt)` runs one step: start new components, update every component, deliver all queued messages,
 *   then destroy the Things marked for destruction (calling their components' `destroy`).
 * - Messages sent outside a tick (from asynchronous I/O, the DOM, or the host) are delivered in a microtask step.
 */
export class Program {
  readonly #things = new Map<string, ThingRecord>();
  readonly #prefabs = new Map<string, ThingSpec>();
  #queue: Message[] = [];
  #head = 0;
  #scheduled = false;
  #stepping = false;
  #pendingWork = 0;
  #idleWaiters: (() => void)[] = [];
  #timeScale = 1;
  #spawned = 0;
  #ended = false;
  readonly #onError: (error: unknown, message?: Message) => void;
  readonly #onUndelivered: (message: Message) => void;
  readonly #maxMessages: number;
  readonly #runtime: Runtime;

  constructor(options: ProgramOptions = {}) {
    this.#onError = options.onError ?? ((error) => console.error(error));
    this.#onUndelivered = options.onUndelivered ?? (() => undefined);
    this.#maxMessages = options.maxMessagesPerStep ?? 100000;
    this.#runtime = {
      enqueue: (message) => this.#enqueue(message),
      spawn: (prefab, spawnOptions) => this.#spawn(prefab, spawnOptions),
      destroyThing: (id) => this.#markDestroy(id),
      destroyTagged: (tag) => {
        for (const thing of this.#things.values()) if (thing.tags.has(tag)) thing.destroying = true;
      },
      setTimeScale: (scale) => {
        this.#timeScale = Number.isFinite(scale) && scale >= 0 ? scale : 1;
      },
      defer: (work) => this.#defer(work),
    };
  }

  /** Add a Thing. Its components start before their first update or message. Returns the Thing's id. */
  addThing(spec: ThingSpec): string {
    if (this.#ended) throw new Error("This Program has ended.");
    const id = spec.id ?? `thing-${++this.#spawned}`;
    if (this.#things.has(id)) throw new Error(`A Thing with id "${id}" already exists.`);
    const record: ThingRecord = { id, tags: new Set(spec.tags ?? []), components: new Map(), destroying: false };
    for (const componentSpec of spec.components) {
      if (record.components.has(componentSpec.key)) throw new Error(`Thing "${id}" has two components with key "${componentSpec.key}".`);
      if (componentSpec.key === "*") throw new Error('"*" is not a valid component key.');
      const instance = new componentSpec.type();
      for (const [name, value] of Object.entries(componentSpec.props ?? {})) {
        if (!Object.prototype.hasOwnProperty.call(instance, name)) {
          throw new Error(`${componentSpec.type.name} has no property "${name}".`);
        }
        (instance as unknown as Record<string, unknown>)[name] = value;
      }
      bindComponent(instance, { runtime: this.#runtime, thing: id, key: componentSpec.key });
      record.components.set(componentSpec.key, { key: componentSpec.key, instance, started: false });
    }
    this.#things.set(id, record);
    this.#schedule();
    return id;
  }

  /** Register a prefab that components can spawn by name. */
  registerPrefab(name: string, spec: Omit<ThingSpec, "id">): void {
    this.#prefabs.set(name, spec);
  }

  /** Send a message from outside the Program (the host app, a test, a DOM event). */
  send(to: ResolvedAddress, action: string, payload: Payload = {}): void {
    this.#enqueue({ to, action, payload });
  }

  /** Run one step: start, update every component with dt (times the time scale), deliver messages, destroy. */
  tick(dt: number): void {
    this.#step(Number.isFinite(dt) && dt > 0 ? dt : 0);
  }

  /** Resolves when no messages are queued, no component waits to start, and no deferred work is running. */
  whenIdle(): Promise<void> {
    if (this.#isIdle()) return Promise.resolve();
    return new Promise((resolve) => this.#idleWaiters.push(resolve));
  }

  /** Destroy one Thing from outside the Program, at the end of the next step. */
  destroyThing(id: string): void {
    this.#markDestroy(id);
    this.#schedule();
  }

  /** Ids of the Things currently in the Program, in the order they were added. */
  thingIds(): string[] {
    return [...this.#things.keys()];
  }

  /** Destroy every Thing (calling `destroy` hooks) and stop the Program. */
  end(): void {
    if (this.#ended) return;
    for (const thing of this.#things.values()) thing.destroying = true;
    this.#cleanup();
    this.#ended = true;
    this.#queue = [];
    this.#head = 0;
    this.#resolveIdle();
  }

  #enqueue(message: Message): void {
    if (this.#ended) return;
    this.#queue.push(message);
    this.#schedule();
  }

  #spawn(prefab: string, options: SpawnOptions = {}): void {
    const spec = this.#prefabs.get(prefab);
    if (!spec) {
      this.#onError(new Error(`Unknown prefab "${prefab}".`));
      return;
    }
    const overrides = options.overrides ?? {};
    for (const key of Object.keys(overrides)) {
      if (!spec.components.some((c) => c.key === key)) {
        this.#onError(new Error(`Prefab "${prefab}" has no component "${key}" to override.`));
        return;
      }
    }
    try {
      this.addThing({
        id: options.id ?? `${prefab}-${++this.#spawned}`,
        tags: spec.tags,
        components: spec.components.map((c) => ({ ...c, props: copyData({ ...c.props, ...overrides[c.key] }) })),
      });
    } catch (error) {
      this.#onError(error);
    }
  }

  #markDestroy(id: string): void {
    const thing = this.#things.get(id);
    if (thing) thing.destroying = true;
  }

  #defer(work: Promise<unknown>): void {
    this.#pendingWork++;
    work
      .catch((error: unknown) => this.#onError(error))
      .finally(() => {
        this.#pendingWork--;
        this.#resolveIdle();
      });
  }

  #schedule(): void {
    if (this.#scheduled || this.#stepping || this.#ended) return;
    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;
      this.#step(null);
    });
  }

  #step(dt: number | null): void {
    if (this.#ended || this.#stepping) return;
    this.#stepping = true;
    try {
      this.#startPending();
      if (dt !== null) {
        const scaled = dt * this.#timeScale;
        for (const thing of [...this.#things.values()]) {
          for (const entry of [...thing.components.values()]) {
            if (!entry.started || !entry.instance.update) continue;
            try {
              entry.instance.update(scaled);
            } catch (error) {
              this.#onError(error);
            }
          }
        }
      }
      // Deliver messages; Things spawned along the way start in this same step.
      let budget = this.#maxMessages;
      do {
        budget -= this.#drain(budget);
        this.#startPending();
      } while (budget > 0 && this.#head < this.#queue.length);
      this.#cleanup();
    } finally {
      this.#stepping = false;
    }
    if (this.#head < this.#queue.length) {
      // Too many messages for one step: continue later without starving the event loop.
      setTimeout(() => this.#step(null), 0);
    } else {
      this.#resolveIdle();
    }
  }

  #startPending(): void {
    for (let round = 0; round < 1000; round++) {
      let started = 0;
      for (const thing of [...this.#things.values()]) {
        for (const entry of [...thing.components.values()]) {
          if (!entry.started) {
            this.#start(entry);
            started++;
          }
        }
      }
      if (started === 0) return;
    }
  }

  #start(entry: Entry): void {
    entry.started = true;
    try {
      entry.instance.start?.();
    } catch (error) {
      this.#onError(error);
    }
  }

  /** Deliver up to `budget` messages; returns how many were delivered. */
  #drain(budget: number): number {
    let delivered = 0;
    while (this.#head < this.#queue.length && delivered < budget) {
      const message = this.#queue[this.#head++] as Message;
      delivered++;
      this.#deliver(message);
    }
    this.#queue = this.#queue.slice(this.#head);
    this.#head = 0;
    return delivered;
  }

  #deliver(message: Message): void {
    const thing = this.#things.get(message.to.thing);
    if (!thing) {
      this.#onUndelivered(message);
      return;
    }
    if (RESERVED_NAMES.has(message.action)) {
      this.#onError(new Error(`"${message.action}" is reserved and cannot be sent as an action.`), message);
      return;
    }
    const targets =
      message.to.component === "*"
        ? [...thing.components.values()].filter((e) => typeof (e.instance as unknown as Record<string, unknown>)[message.action] === "function")
        : [thing.components.get(message.to.component)].filter((e): e is Entry => e !== undefined);
    if (targets.length === 0) {
      if (message.to.component !== "*") this.#onUndelivered(message);
      return;
    }
    for (const entry of targets) {
      const action = (entry.instance as unknown as Record<string, unknown>)[message.action];
      if (typeof action !== "function") {
        this.#onError(new Error(`${entry.instance.constructor.name} ("${thing.id}/${entry.key}") has no action "${message.action}".`), message);
        continue;
      }
      if (!entry.started) this.#start(entry);
      try {
        const returned: unknown = action.call(entry.instance, message.payload, message.from);
        if (returned !== undefined) {
          // Rule: components never return values to each other; answers go through reply().
          this.#onError(new Error(`${entry.instance.constructor.name}.${message.action} returned a value. Actions must not return; answer with this.reply() (and use this.defer() for async work).`), message);
        }
      } catch (error) {
        this.#onError(error, message);
      }
    }
  }

  #cleanup(): void {
    for (const thing of [...this.#things.values()]) {
      if (!thing.destroying) continue;
      for (const entry of [...thing.components.values()].reverse()) {
        if (!entry.started || !entry.instance.destroy) continue;
        try {
          entry.instance.destroy();
        } catch (error) {
          this.#onError(error);
        }
      }
      this.#things.delete(thing.id);
    }
  }

  #isIdle(): boolean {
    if (this.#ended) return true;
    if (this.#head < this.#queue.length || this.#scheduled || this.#stepping || this.#pendingWork > 0) return false;
    for (const thing of this.#things.values()) for (const entry of thing.components.values()) if (!entry.started) return false;
    return true;
  }

  #resolveIdle(): void {
    if (!this.#isIdle()) return;
    const waiters = this.#idleWaiters;
    this.#idleWaiters = [];
    for (const resolve of waiters) resolve();
  }
}
