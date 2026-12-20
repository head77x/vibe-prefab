# TypeScript catalog

The first Vibe Prefab catalog. Every component follows [ARCHITECTURE.md](../../ARCHITECTURE.md).

## Layout

- `src/framework/component.ts` — the `Component` base class: properties, actions, lifecycle hooks, `send` / `broadcast` / `reply` / `replyTo`, and runtime services
- `src/framework/program.ts` — `Program` (Things, prefabs, the message queue, `tick`, `whenIdle`, `end`) and the `use()` helper
- `src/framework/testing.ts` — `createTestProgram()` and the recording `Probe` component for tests
- `src/interfaces/` — `audio`, `http`, `input`, `llm`, `physics`, `renderer`, `stage`, `storage`, and `ui`, each with a shared conformance test kit (see [`docs/interfaces.md`](../../docs/interfaces.md))
- `src/components/` — one folder per component (`component.json`, `index.ts`, `index.test.ts`)
- `src/catalog.ts` — every component, for validation and tests (apps import components directly)
- `src/schema.ts` — manifest types, `validateManifest()`, and `checkComponent()` (class vs. manifest)
- `schema/component-manifest.schema.json` — JSON Schema for `component.json`

## Components

The list of components is generated from their manifests, so it is always complete: see [`docs/components.md`](../../docs/components.md) (one line each, by tag, by interface) and [`docs/components/`](../../docs/components/) (one page per component).

## Commands

Run these from the repository root:

```bash
npm install
npm test
npm run catalog:validate
```

## A small Program

```ts
import { Transform } from "./src/components/transform/index.js";
import { Velocity } from "./src/components/velocity/index.js";
import { createTestProgram } from "./src/framework/testing.js";
import { use } from "./src/framework/program.js";

const t = createTestProgram([
  { id: "ball", components: [use("transform", Transform), use("velocity", Velocity, { vx: 2 })] },
]);
t.program.tick(0.5); // Velocity sends moveBy({ dx: 1 }) to the Transform
await t.request({ thing: "ball", component: "transform" }, "getPose", { reply: t.replyTo("pose") });
// t.payloads("pose")[0].x === 1
```
