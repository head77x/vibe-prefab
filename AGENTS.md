# AGENTS.md

Instructions for AI coding agents.

- **Working on Vibe Prefab itself** (the framework, the catalog, the tools): follow [CLAUDE.md](CLAUDE.md) and [ARCHITECTURE.md](ARCHITECTURE.md).
- **Building an app with Vibe Prefab:** start at [llms.txt](llms.txt), then [docs/ai-guide.md](docs/ai-guide.md) and [docs/components.md](docs/components.md).
- **Upgrading an app to a newer Vibe Prefab tag:** follow [docs/migration.md](docs/migration.md), every section from the app's current tag to the target, in order.
- **Changing a component's public API here** (removing or renaming an action, property, or event, or changing a data shape an app may store): add what breaks and what to write instead to [docs/migration.md](docs/migration.md) under the next version, in the same pull request.
- **Fix the framework, not the app.** When an app meets a bug or a missing feature in Vibe Prefab, fix it in Vibe Prefab, never around it in the app: no stand-in control for one that does not work (a button instead of a broken check box), no app code doing what a component should (counting what a dataset cannot), and no copied framework code. Fix the component with a test that catches the bug (a browser smoke test when only a browser shows it), or extend the component for the new use; release a new tag; raise the app's `vibe-prefab` tag; and the app uses the fixed feature as intended. If an app truly cannot wait, agree a temporary workaround with the person first, note the framework fix it waits for, and remove it as soon as the tag is out.
