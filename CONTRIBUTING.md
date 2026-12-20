# Contributing to Vibe Prefab

Thank you for wanting to help. This is an open catalog: new components, clearer contracts, tests, and docs are all useful.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and read [ARCHITECTURE.md](ARCHITECTURE.md). Its rules apply to every contribution.

## How to get started

1. Fork the repository and create a branch from `main`.
2. Install Node.js 20 or later.
3. From the repository root, run `npm install`.
4. Run `npm run typecheck`, `npm test`, and `npm run catalog:validate` before you open a pull request.

You do not need a GPU. The workspace is ordinary Node.js and TypeScript.

## What we are looking for

- New components with a complete manifest, implementation, and tests
- New implementations of an interface, such as another renderer, storage, or input device
- Refactors that let an existing component cover a new use
- Fixes to components, interfaces, or the framework
- Documentation that makes the catalog easier to use
- Catalog support for a new language (open an issue first)

Please do not add a decision model or a large code-generation system in this repository unless a maintainer has agreed to that work in an issue.

## Propose a component first

Open a **Component proposal** issue before you write a new component. List its properties, actions, lifecycle hooks, and any interface it implements. Say why no existing component can be refactored to cover the need.

A good component:

- Does one job, and makes sense outside the app that first needed it
- Exposes its settings and visible state as properties with defaults
- Exposes what others can ask of it as actions; actions never return values
- Talks to other components only by messages, and reads their values by request and reply
- Keeps internal state and helpers in `#private` fields and methods
- Is covered by tests that drive it through a Program

**One module, one code.** If a component almost fits a new use, refactor it so that it fits. Do not add a near-copy. If it keeps needing new branches, its boundary is wrong; raise that in an issue.

## Add a component

1. Open or link to a component proposal issue.
2. Create `languages/typescript/src/components/<component-name>/` (lowercase kebab-case).
3. Add these files:
   - `index.ts`: a class that extends `Component`.
   - `component.json`: the manifest. Schema: `languages/typescript/schema/component-manifest.schema.json`.
   - `index.test.ts`: the tests. `createTestProgram()` from `src/framework/testing.ts` gives you a Program with a recording probe.
4. Register it in `languages/typescript/src/catalog.ts`.
5. If it implements an interface, list the interface in `implements` and run the interface's conformance tests (`runStorageConformance`, `runRendererConformance`, `runInputConformance`).
6. Run `npm run catalog:validate`. It fails if the manifest and the class disagree on properties, defaults, actions, or lifecycle hooks.

## Add an interface

An interface is a set of actions that interchangeable components provide. Put it in `languages/typescript/src/interfaces/` with a shared conformance test kit, and register it in `interfaces/index.ts`. A new interface needs a proposal issue first.

## Pull requests

- Keep the change focused. One component or one fix per pull request is easiest to review.
- Use the pull request template.
- Include tests for behavior changes.
- Write a short summary of what changed and why, and link the related issue.

## Issues and labels

- **Component proposal** — suggest a new component
- **Bug** — something does not match its manifest, interface, or docs
- **Good first issue** — a starter task for new contributors

## License of contributions

Vibe Prefab is licensed under the [Apache License, Version 2.0](LICENSE). Unless you say otherwise in writing, any contribution you submit is licensed under the same terms, as section 5 of the license describes. Start every new `.ts` or `.mjs` file with `// SPDX-License-Identifier: Apache-2.0`; `npm test` checks this.
