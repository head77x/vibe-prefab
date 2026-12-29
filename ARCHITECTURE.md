# Architecture and conventions

These rules apply to all code in Vibe Prefab, for human contributors and AI assistants alike. They exist so that an AI can build an app by choosing and combining tested components instead of writing the same code again (see the README). The design follows the GameObject-and-Component model of game engines such as Unity. It is used for every kind of program, not only games.

## 1. Three levels: Component, Thing, Program

| Level | Made of | Example |
|---|---|---|
| **Component** | One or more functions: its properties and actions | `Transform`, `Health`, `StorageFs`, `TextSearch` |
| **Thing** | One or more Components | A player ship: `Transform` + `Velocity` + `Health` + `Weapon` + `ShapeRenderer` … |
| **Program** | One or more Things | A shooter game, a notes app |

Reusable behavior lives in components. A Thing is a configuration: which components it carries and their property values. A Program is a set of Things plus prefabs, which are Thing templates that can be spawned at runtime.

## 2. Components

A component is a TypeScript class that extends `Component` (`languages/typescript/src/framework/component.ts`).

### 2.1 Properties and actions

- **Properties** are the class's public fields. Each one has a default value. They are the component's settings and its visible state, like the fields of a Unity component shown in the Inspector.
- **Actions** are the class's public methods. Each action takes one payload object and returns nothing (`void`).
- **Internal state and helpers** use `#private` fields and `#private` methods. Anything public is part of the contract.
- `component.json` lists exactly the public fields and public methods, and the validator checks this (§6).

```ts
export class Velocity extends Component {
  vx = 0;                                           // property
  vy = 0;                                           // property
  transform: Address = { component: "transform" };  // property: a dependency, by address

  update(dt: number): void {                        // lifecycle hook
    this.send(this.transform, "moveBy", { dx: this.vx * dt, dy: this.vy * dt });
  }

  set({ vx = this.vx, vy = this.vy }: { vx?: number; vy?: number }): void {   // action
    this.vx = vx;
    this.vy = vy;
  }
}
```

### 2.2 Lifecycle: created and destroyed by the language, hooks called by the Program

TypeScript's memory management creates and frees component objects. The Program calls three reserved hooks automatically:

| Hook | When it is called |
|---|---|
| `start()` | Once, before the component's first `update` and before it receives its first message |
| `update(dt)` | Every `Program.tick(dt)`, with dt multiplied by the time scale. A time scale of 0 pauses time, but updates still run |
| `destroy()` | Once, when its Thing is destroyed or the Program ends |

A garbage-collected language cannot tell code when an object is freed. So `destroy()` runs when the Program removes the Thing, not when the garbage collector runs; Unity's `OnDestroy` works the same way. Reserved names (`start`, `update`, `destroy`, and the base-class methods) can never be sent as actions.

### 2.3 Communication: only by calling other components

Components never hold references to each other and never return values to each other. The only way to talk is to ask another component to run one of its actions:

```ts
this.send({ thing: "director", component: "score" }, "add", { points: 100 });  // another Thing
this.send({ component: "velocity" }, "set", { vx: 2 });                         // same Thing
this.broadcast("onHit", { other, otherLayer });                                 // every component on this Thing that has the action
```

**Reading a value is also a request.** The asking component sends a `Reply`: an address plus one of its own action names, with optional context. The answering component calls that action:

```ts
// Asking
this.send(this.transform, "getPose", { reply: this.replyTo("onPose", { reason: "fire" }) });
onPose({ x, y, context }: Pose & { context: { reason: string } }): void { … }

// Answering (inside Transform)
getPose({ reply }: { reply?: Reply }): void {
  this.reply(reply, { x: this.x, y: this.y, … });   // context is passed back automatically
}
```

- **Message queue.** Every message goes through the Program's FIFO queue. One step runs in this order: start new components, call `update` on every component, then deliver messages until the queue is empty. Messages sent during delivery are delivered in the same step, and Things spawned on the way start in that step too. Finally, Things marked for destruction are destroyed. Messages sent outside a tick (asynchronous I/O replies, DOM events, the host) are delivered in a microtask step.
- **Undelivered messages** are dropped and reported to `onUndelivered`, for example when the target Thing was already destroyed. That is normal in games, where a bullet can vanish while a message to it is still in flight.
- **Failures.** A request that can fail answers with `{ error: string }` instead of its result. An exception thrown inside an action or hook is reported to the Program's `onError`.
- **No return, enforced.** Actions are typed `: void`. If an action returns anything (a value, or a promise from an `async` method), the Program reports it to `onError`. Asynchronous work goes through `this.defer()` and answers with `this.reply()`.
- **Dependencies are properties.** A component that talks to another one takes the target's address as a property, such as `transform: Address = { component: "transform" }`. A Thing can rewire it without code changes.

### 2.4 Runtime services

Besides messaging, a component may ask the Program, never another component, to do these lifecycle operations:
- `spawn(prefab, { id?, overrides? })` creates a Thing from a prefab.
- `destroyThing(id?)` and `destroyTagged(tag)` remove Things.
- `setTimeScale(scale)` speeds up, slows down, or pauses time.
- `defer(promise)` registers asynchronous work, so `Program.whenIdle()` waits for it.

## 3. Things

```ts
program.addThing({
  id: "player",
  tags: ["player"],
  components: [
    use("transform", Transform, { y: -9.5 }),
    use("velocity", Velocity),
    use("health", Health, { hp: 3, hurtBy: ["enemy"], listeners: [{ thing: "director", component: "director" }] }),
  ],
});
```

- Each component on a Thing has a unique **key**. Messages are addressed as `{ thing: id, component: key }`.
- `use(key, Class, props)` type-checks property names and values. An unknown property is an error.
- **Prefabs** are registered with `program.registerPrefab(name, spec)` and spawned with per-component property **overrides**. Arrays and plain objects in prefab properties are copied for each spawned Thing.
- **Tags** group Things, so they can be destroyed together.

## 4. Programs

- `new Program({ onError, onUndelivered })`, then `addThing(...)` and `registerPrefab(...)`.
- A game drives it with `tick(dt)` from its frame loop. An event-driven app (a CLI or a form) never ticks: its messages are delivered as they arrive.
- `whenIdle()` resolves when no messages are queued, no component is waiting to start, and no deferred work is running. Tests and CLIs use it.
- `end()` destroys every Thing and calls their `destroy` hooks.

The host entry (`web/main.ts`, `cli/main.ts`) only chooses platform components and creates the Program. All app logic lives in components.

## 5. Interfaces: interchangeable components

An **interface** (`languages/typescript/src/interfaces/`) is a named set of actions that several components provide:

| Interface | Actions | Components |
|---|---|---|
| `storage` | `list`, `read`, `write`, `remove`, `writeBytes` (replace or append), `readBytes` (a range), `stat`, `blob`, `space`, `persist` | `storage-memory`, `storage-fs`, `storage-indexeddb`, `storage-opfs`, `storage-s3` |
| `database` | `put`, `get`, `delete`, `query`, `scan`, `batchWrite` (named tables with a partition key and an optional sort key) | `database-memory`, `database-dynamodb` |
| `email` | `sendMail` (one message: to, subject, text, optional html / from / replyTo) | `email-memory`, `email-ses` |
| `renderer` | `submit`, `setCamera`, `setLight`, `removeLight`, `setBackground` (draws in `update`), `pick` (the drawn object under a point of the view) | `renderer-three`, `renderer-memory` |
| `input` | `read` (one snapshot per tick) | `input-keyboard`, `input-scripted` |
| `stage` | `place`, `remove`, `setView`, `focus`, `get` (page panels in 3D space) | `stage-css3d` |
| `physics` | `setCollider`, `setBody`, `addForce`, `teleport`, `setJoint`, `setEffector`, `raycast`, `overlap`, `moveCharacter`, `getBody`… (steps on a fixed time step; sends `onBodyState` and `onContact`) | `physics-world` |
| `audio` | `setSource`, `play`, `pause`, `resume`, `stop`, `playOneShot`, `setListener`, `setReverbZone`, `setVolume`, `setGroupVolume`, `getSource`, `getStats` (sends a source's owner `onSourceEnded`) | `audio-webaudio`, `audio-memory` |
| `http` | `request` (one HTTP request; any status is a response, only "no response" is `{ error }`; `responseType: "bytes"` for binary bodies and byte ranges) | `http-fetch`, `http-memory` |
| `ui` | `mount`, `setParent`, `attrs`, `style`, `text`, `content`, `layout`, `container`, `setValue`, `focus`, `draw`, `listen`, `dispatch`, `media`, `get`, `getViewport` (controls as elements keyed by Thing id; VCL and FMX aligns, margins, anchors; optional `className` on elements and content nodes) | `ui-dom`, `ui-memory` |

- Other components address "the renderer" or "the storage" by key, never by class.
- Every implementation passes its interface's shared conformance tests (`run*Conformance`).
- **To swap an engine** (for example, three.js for a better renderer), write one new component that implements the interface and passes the conformance tests, then change the one line in the host entry that chooses it. No game code changes.
- When a new need cannot be expressed, extend the interface and every implementation together. Never put engine-specific calls in other components.

## 6. Manifests and validation

Every component has a `component.json` (schema: `languages/typescript/schema/component-manifest.schema.json`):

- `name` (kebab-case, also the folder name), `class`, `version`, `language`, `description`
- `platform`: `any`, `browser`, or `node`
- `implements`: the interfaces it provides, if any
- `properties`: exactly the public fields, with types, descriptions, and defaults
- `actions`: exactly the public methods other than lifecycle hooks, with payload fields and reply fields
- `lifecycle`: the hooks it implements

`npm run catalog:validate` (and the test suite) checks every catalog component against its class:
- the public fields equal the listed properties, and the defaults match
- the public methods equal the listed actions
- the lifecycle hooks match
- the implemented interfaces' actions exist

App components in an app repository's `apps/<app>/components/` follow the same rules, and each app's tests run the same check (`checkComponent` from `vibe-prefab/schema.js`).

Manifests are generated, not written by hand: `node tools/component-manifest.mjs <folder…>` reads `index.ts` (JSDoc for descriptions; class tags `@platform`, `@implements`, `@tags`; method tag `@replies field: type - description`) and takes defaults from a real instance. `node tools/generate-catalog.mjs` rewrites `catalog.ts` and `catalog-web.ts` (the browser components without three.js, which the editor offers and its exported pages ship).

## 7. One module, one code

When a component could be reused but does not quite fit, **refactor that component** so it covers the new use. Do not add a sibling function, class, wrapper, interface, or near-copy. Existing uses and tests must keep passing.

For example, `Bounds` has `onExit: "clamp" | "destroy"`. It is not split into a `ClampPosition` and a `DestroyOutside`.

If every new use case needs another branch or option, the component's boundary is wrong. In that case, stop and redesign the split (smaller components, or a merge) before going on.

## 8. Where code goes

| What | Where |
|---|---|
| Framework (Component, Program, testing helpers) | `languages/typescript/src/framework/` |
| Interfaces and their conformance tests | `languages/typescript/src/interfaces/` |
| Reusable components, with no knowledge of a particular app | `languages/typescript/src/components/<name>/` |
| Shared build tools | `tools/` |
| Examples that verify the benchmarks | `examples/<name>/` |
| An app's own components (its game flow, its UI) | your app repository: `apps/<app>/components/<name>/` |
| How an app's Things and prefabs are assembled | your app repository: `apps/<app>/things.ts` |
| Host entries that choose platform components | your app repository: `apps/<app>/web/main.ts`, `apps/<app>/cli/main.ts` |

Apps live in their own repositories and depend on the `vibe-prefab` package; see [docs/building-apps.md](docs/building-apps.md). The examples in this repository use the same layout.

A component that names one app's concepts, such as "notes" or "gunner", belongs to that app. A component that would make sense in another program belongs in the catalog.
