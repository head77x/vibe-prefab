# AGENTS.md

Instructions for AI coding agents: follow [CLAUDE.md](CLAUDE.md). Before building, read `node_modules/vibe-prefab/llms.txt` and the files it points to.

**Upgrading Vibe Prefab.** To move this app to a newer `vibe-prefab` tag, read the new version's `docs/migration.md` (in the Vibe Prefab repository, or in `node_modules/vibe-prefab/docs/migration.md` after installing the new tag) and do every section from this app's current tag to the new one, in order. Change the app to fit the framework, never the other way round.

**Fix the framework, not the app.** When an app meets a bug or a missing feature in Vibe Prefab, fix it in Vibe Prefab, never around it in the app: no stand-in control for one that does not work (a button instead of a broken check box), no app code doing what a component should (counting what a dataset cannot), and no copied framework code. Fix the component with a test that catches the bug (a browser smoke test when only a browser shows it), or extend the component for the new use; release a new tag; raise the app's `vibe-prefab` tag; and the app uses the fixed feature as intended. If an app truly cannot wait, agree a temporary workaround with the person first, note the framework fix it waits for, and remove it as soon as the tag is out.
