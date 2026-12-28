# Vibe Prefab

**Prefabs for vibe coding.** An open catalog of tested, reusable components that your AI assembles into apps, instead of writing the same code again for every app. Programs are built the way game engines build scenes: **Components** make up **Things**, and Things make up **Programs**. TypeScript is first; other languages will follow.

## Why it exists

Vibe coders hand their coding to AI, and the AI writes the same code over and over: a position, a timer, a collision check, a list box, a key-value store, a renderer. Every app pays for that code again in tokens, and every rewrite can bring new bugs.

Vibe Prefab improves this with a legacy our predecessors left us: **object-oriented programming**. Reusable code is gathered once into components with strict, tested contracts. When you vibe code, the AI **chooses and combines the objects it needs** to build the service you want, and writes new code only for what is truly specific to your app.

The goal is to **cut the tokens that vibe coding spends**, and so, in the end, to make AI coding more efficient and more reliable.

> **한국어 요약.** 지금 수많은 바이브 코더가 코딩을 AI에게 맡기는데, AI는 앱마다 같은 코드를 수없이 다시 만들고 있습니다. Vibe Prefab은 선배들에게 물려받은 OOP라는 레거시를 적극 활용해 이 상황을 개선하려고 만든 프레임워크입니다. 재사용 가능한 코드를 모두 컴포넌트로 묶어 두고, 바이브 코딩을 할 때 AI가 필요한 객체를 조합해 원하는 서비스를 만들게 합니다. 이렇게 바이브 코딩에 드는 토큰 소모량을 줄여, AI가 코딩하는 효율을 높이는 것이 목적입니다.

## For AI assistants

Start at [`llms.txt`](llms.txt). Read [`docs/ai-guide.md`](docs/ai-guide.md) once (the model, a recipe, a complete example, the rules), pick components from [`docs/components.md`](docs/components.md) (one line each, with where to put them), and open only the pages you need in [`docs/components/`](docs/components/). [`llms-full.txt`](llms-full.txt) has all of it in one file. The component and interface docs are generated from the component manifests and checked in CI, so they always match the code. All of them ship in the package too: `node_modules/vibe-prefab/llms.txt`.

## What it is

Vibe Prefab collects small components with clear contracts. Each component has **properties** (its settings and state) and **actions** (what other components can ask it to do). Components never call each other directly or return values to each other. They send messages through the Program's queue. Reading a value is a request that gets answered with a reply.

You build a program by choosing components, putting them on Things, and setting their properties. You do not write or generate all of the code from scratch.

The rules are in [ARCHITECTURE.md](ARCHITECTURE.md). This repository is the framework, the catalog, and examples built from it; apps live in their own repositories.

## How it fits together

```ts
const program = new Program();
program.addThing({
  id: "ship",
  components: [
    use("transform", Transform, { y: -9 }),
    use("velocity", Velocity, { vy: 2 }),   // moves the transform every update, by message
    use("shape", ShapeRenderer, { shape: "cone", color: "#4fd1ff" }),
  ],
});
program.addThing({ id: "screen", components: [use("renderer", RendererThree)] });
requestAnimationFrame(function frame() { program.tick(1 / 60); requestAnimationFrame(frame); });
```

- **Lifecycle.** `start()`, `update(dt)`, and `destroy()` are called automatically, like Unity's Start, Update, and OnDestroy.
- **Interfaces.** Interchangeable components implement one interface: `storage` (memory, files, IndexedDB, OPFS; text or large binary files), `renderer` (three.js, memory), `input` (keyboard, scripted), `stage` (CSS 3D), `ui` (HTML elements, memory), `http` (fetch, in-process server), and `physics` (a built-in 2D / 3D engine). They pass the same conformance tests, so swapping the rendering engine is one new component and one changed line.
- **Reuse rule.** One module, one code: when a component almost fits, refactor it instead of copying it into a variant.

## Build your own app

Apps are built top-down. Start from a real app, split it into Things and Components only as far as needed, then assemble it. Your app lives in **its own repository** and depends on the `vibe-prefab` package. It can stay private and be sold: Vibe Prefab's Apache 2.0 license only asks that its copyright and license notice travel with what you ship, and the single-HTML build puts that notice in for you.

- [`docs/building-apps.md`](docs/building-apps.md) explains how to start an app repository, how it uses the package, and what the license asks of you.
- [`docs/migration.md`](docs/migration.md) lists, version by version, what an app on an older tag changes to run on a newer one.
- [`templates/app/`](templates/app/) is a ready-to-copy app repository with one small app, its tests, CI, and a `CLAUDE.md` for AI-assisted work.

## Examples

Component families can also be built by benchmarking a proven product: the UI controls follow the Delphi / C++Builder component palette ([`docs/benchmark-delphi.md`](docs/benchmark-delphi.md)), and game and scene components follow Unity ([`docs/benchmark-unity.md`](docs/benchmark-unity.md)). [`CLAUDE.md`](CLAUDE.md) describes both workflows. These examples verify the benchmarks:

- [`examples/component-gallery`](examples/component-gallery/README.md) — every Delphi-style control and system component on one form, with an event log. It verifies the [Delphi / C++Builder benchmark](docs/benchmark-delphi.md).
- [`examples/scene-gallery`](examples/scene-gallery/README.md) — Unity-style scenes (2D and 3D physics, and more with each stage) built from the [Unity benchmark](docs/benchmark-unity.md) components.

## Languages

TypeScript is the first language. Other languages will get their own catalogs that follow the same rules. See [`languages/README.md`](languages/README.md).

## Repo layout

```text
.
├── ARCHITECTURE.md              # the conventions every component, Thing, and Program follows
├── CLAUDE.md                    # workflow and rules for AI-assisted development
├── LICENSE, NOTICE              # Apache License 2.0 and the copyright notice
├── llms.txt, llms-full.txt      # entry points for AI assistants (llms-full.txt is generated)
├── languages/
│   └── typescript/
│       ├── schema/              # JSON Schema for component.json
│       └── src/
│           ├── framework/       # Component, Program (message queue, lifecycle), test helpers
│           ├── interfaces/      # storage, database, renderer, input, stage, ui, http + shared conformance tests
│           ├── components/      # one folder per reusable component
│           ├── catalog.ts       # every component, for validation and tests
│           ├── catalog-web.ts   # the browser components without three.js (for editors and data-driven runtimes)
│           ├── schema.ts        # manifest types and the class-vs-manifest checker
│           └── validate-catalog.ts
├── examples/
│   ├── component-gallery/       # every Delphi-style control on one form (benchmark check)
│   └── scene-gallery/           # Unity-style scenes (benchmark check)
├── templates/
│   └── app/                     # a ready-to-copy app repository (0BSD: make it yours)
├── docs/
│   ├── ai-guide.md              # for AI assistants: the model, a recipe, an example, the rules
│   ├── components.md            # every component in one line, by tag, by interface (generated)
│   ├── components/              # one page per component (generated)
│   ├── interfaces.md            # the interfaces and their actions (generated)
│   ├── building-apps.md         # start your own (private or commercial) app repository
│   ├── benchmark-delphi.md      # Delphi / C++Builder component → Vibe Prefab mapping
│   └── benchmark-unity.md       # Unity component → Vibe Prefab mapping
├── tools/
│   ├── single-html.mjs          # bundle + inline into one offline HTML file
│   ├── component-manifest.mjs   # generate component.json from index.ts and its JSDoc
│   ├── generate-catalog.mjs     # regenerate catalog.ts from the component folders
│   ├── generate-docs.mjs        # regenerate the AI-ready docs from the manifests (npm test checks them)
│   └── template-test.mjs        # pack this package and build and test templates/app with it
└── .github/                     # issue and pull request templates, CI
```

Each component folder contains:

- `component.json` — the manifest: name, class, platform, properties, actions, lifecycle hooks, and implemented interfaces
- `index.ts` — the component class
- `index.test.ts` — its tests

## Run and build

You need [Node.js](https://nodejs.org/) 20 or later.

```bash
npm install
npm run typecheck
npm test
npm run catalog:validate
```

- `npm run typecheck` checks the types of the catalog and the examples.
- `npm test` runs the framework and component tests, then builds and tests the examples.
- `npm run docs:generate` regenerates `docs/components.md`, `docs/components/`, `docs/interfaces.md`, and `llms-full.txt` after a component changes. `npm test` fails when they are out of date.
- `npm run catalog:validate` checks every `component.json` against its class: properties, defaults, actions, lifecycle hooks, and interfaces.
- `npm run gallery:build` and `npm run scene:build` build the examples into `examples/*/dist/`. These builds work offline after `npm install`.
- `npm run template:test` packs this package and builds and tests `templates/app` with it, the way an app repository uses it.

## How to contribute

Everyone is welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md), [ARCHITECTURE.md](ARCHITECTURE.md), and the [Code of Conduct](CODE_OF_CONDUCT.md).

Good first steps:

- Open a **component proposal** issue before adding a new component.
- Pick a [good first issue](https://github.com/head77x/vibe-prefab/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).
- Improve docs, examples, or tests.

## License

Vibe Prefab is licensed under the [Apache License, Version 2.0](LICENSE). Copyright 2026 Brandon Chung; see [NOTICE](NOTICE).

You may use it in private and commercial apps, change it, and keep your own app's code closed. When you ship something that contains Vibe Prefab, keep its copyright and license notice with it. The files under [`templates/`](templates/) are under the [0BSD license](templates/LICENSE), so you can copy them into your app without any notice.
