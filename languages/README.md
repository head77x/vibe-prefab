# Language catalogs

Each language in Vibe Prefab has its own catalog of components. Catalogs grow on their own, but every catalog follows the same rules from [ARCHITECTURE.md](../ARCHITECTURE.md):

- Components are made of properties and actions.
- Components reach each other only by messages, with no return values.
- `start`, `update`, and `destroy` are lifecycle hooks the Program calls automatically.
- Components make Things, and Things make Programs.

## Current catalogs

- [TypeScript](typescript/README.md) — the first language. New components start here.

## Adding a new language

Open an issue first and describe:

- The language and runtime
- How the Component, Thing, and Program framework (message queue and lifecycle hooks) will be implemented
- How component manifests will be validated against the code
- How tests will run

A new language catalog should include the framework, a manifest schema compatible with `component.json`, at least one interface with its conformance tests, and a short README that explains how to build and test it.
