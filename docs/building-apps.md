# Building apps with Vibe Prefab

Vibe Prefab is the framework and the component catalog. Your apps live in **their own repositories** and use Vibe Prefab as a package. Your app repository can be private, and you can sell what you build with it.

```text
vibe-prefab (this repository, Apache-2.0)        your-apps (your repository, your license)
├── framework, interfaces, components    ──▶    ├── package.json  "vibe-prefab": "github:head77x/vibe-prefab#v0.4.0"
├── tools/ (single-html, manifests)              ├── apps/<app>/things.ts, components/, web/, test/
└── templates/app (copy this to start)           └── LICENSE (yours)
```

## Start an app repository

1. Copy [`templates/app/`](../templates/app/) into a new, empty repository (for example a private one on GitHub). The template files are under the [0BSD license](../templates/LICENSE), so they become yours with no notice to keep.
2. Edit `LICENSE`: put your name or company in it, or replace it with the license you want for your app.
3. Change `name` in `package.json`, and rename `apps/hello` when you start your real app.
4. Run:

```bash
npm install
npm run typecheck
npm test
npm run hello:build   # apps/hello/dist/hello.html: open it from file://
```

The template comes with a `CLAUDE.md` (and `AGENTS.md`) that tells an AI assistant how to build apps from Vibe Prefab components, and a GitHub Actions workflow that runs the typecheck and tests.

## Building with an AI assistant

The package carries docs written for AI assistants, generated from the component manifests so they match the code you installed: `node_modules/vibe-prefab/llms.txt` says what to read, [`ai-guide.md`](ai-guide.md) explains how to assemble an app, [`components.md`](components.md) lists every component in one line with where to put it, and `docs/components/<name>.md` has each component's properties and actions. The template's `CLAUDE.md` points the assistant there.

## When the framework falls short

**Fix the framework, not the app.** When an app meets a bug or a missing feature in Vibe Prefab, fix it in Vibe Prefab, never around it in the app: no stand-in control for one that does not work (a button instead of a broken check box), no app code doing what a component should (counting what a dataset cannot), and no copied framework code. Fix the component with a test that catches the bug (a browser smoke test when only a browser shows it), or extend the component for the new use; release a new tag; raise the app's `vibe-prefab` tag; and the app uses the fixed feature as intended. If an app truly cannot wait, agree a temporary workaround with the person first, note the framework fix it waits for, and remove it as soon as the tag is out.

## How an app uses the package

`package.json` takes Vibe Prefab from GitHub at a tag:

```json
"dependencies": { "vibe-prefab": "github:head77x/vibe-prefab#v0.4.0" }
```

Pin a tag so that your builds do not change underneath you. To upgrade, follow [migration.md](migration.md): read every section from your current tag to the new one, change the tag and run `npm install`, fix what `npm run typecheck` finds with the "write instead" tables, convert any saved data whose shape changed, remove workarounds the new version makes unnecessary, and run `npm test` and your browser smoke tests. Change the app to fit the new framework, not the framework to fit the app.

While the `vibe-prefab` repository is private, npm needs your GitHub access to install it: on your computer, git uses your own GitHub sign-in; in CI, add a repository secret `VIBE_PREFAB_TOKEN` (a fine-grained token with read-only **Contents** access to `head77x/vibe-prefab`). The template's workflow uses the secret when it is there.

Imports name a path under `languages/typescript/src`, without that prefix:

```ts
import { Program, use } from "vibe-prefab/framework/program.js";
import { Button } from "vibe-prefab/components/button/index.js";
import { checkComponent } from "vibe-prefab/schema.js";
```

Build scripts use the shared tools:

```js
import { buildSingleHtml } from "vibe-prefab/tools/single-html.mjs";
```

### Tailwind CSS and other stylesheets

`buildSingleHtml` can inline CSS into the same HTML file. Put `/*APP_STYLE*/` in the template (inside a `<style>` tag) or leave a `</head>`; the build writes the compiled CSS there.

Plain CSS (esbuild bundles `@import` of local files):

```js
await buildSingleHtml({
  entry: "apps/hello/web/main.ts",
  template: "apps/hello/web/index.html",
  outfile: "apps/hello/dist/hello.html",
  css: "apps/hello/web/app.css",
});
```

Tailwind CSS v4: install `tailwindcss` and `@tailwindcss/cli` in the **app** repository (Vibe Prefab does not depend on them). Then:

```js
await buildSingleHtml({
  entry: "apps/wok/web/main.ts",
  template: "apps/wok/web/index.html",
  outfile: "apps/wok/dist/wok.html",
  css: "apps/wok/web/app.css",
  tailwind: true,
});
```

`apps/wok/web/app.css`:

```css
@import "tailwindcss";
```

`tailwind: { input: "apps/wok/web/app.css", content: ["apps/wok/**/*.{ts,html}"] }` is the same compile, and adds `@source` lines when the CSS file does not already list them. If `css` contains `@import "tailwindcss";`, Tailwind runs even without `tailwind: true`. When Tailwind is requested and the CLI is missing, the build throws instead of shipping uncompiled CSS.

On a control Thing, `control.className` (or `setClassName`) adds utility classes; `button.variant` is `"default" | "primary" | "secondary" | "ghost" | "danger"`. ui-dom's default theme lives in `@layer vp-base`, so those utilities override it without `!important`.

The package ships both the TypeScript source and the compiled JavaScript with type declarations. Browser bundles (esbuild) use the source; Node.js (tests, CLIs) and the TypeScript checker use the compiled files.

## Layout of an app

| What | Where |
|---|---|
| The app's own components (its flow, its UI) | `apps/<app>/components/<name>/index.ts` + `component.json` |
| How its Things and prefabs are assembled | `apps/<app>/things.ts` |
| Host entries that choose platform components | `apps/<app>/web/main.ts`, `apps/<app>/cli/main.ts` |
| Headless tests | `apps/<app>/test/app.test.ts` |
| Its build | `apps/<app>/build.mjs`, `apps/<app>/tsconfig.json` |

App components follow the same rules as catalog components ([ARCHITECTURE.md](../ARCHITECTURE.md)). Generate `component.json` from `index.ts` instead of writing it by hand:

```bash
npm run manifest -- apps/<app>/components/<name>
```

and check it in the app's tests with `checkComponent` from `vibe-prefab/schema.js`, as the template does.

## When the catalog is missing something

Do not copy a Vibe Prefab component into your app to change it. If a component almost fits, or you need a new reusable one, change it in Vibe Prefab (a pull request, see [CONTRIBUTING.md](../CONTRIBUTING.md)), then move your app to the new tag. A component that names your app's own concepts stays in your app.

## What the Apache 2.0 license asks of you

This is a plain summary, not legal advice; the [license](../LICENSE) is what counts.

- **You may** use Vibe Prefab in private and commercial apps, change it, and keep your app's own code closed. You do not have to show a "built with Vibe Prefab" mark in your app.
- **When you ship** something that contains Vibe Prefab (an HTML file, a bundle, an installer), keep its copyright and license notice with it. `buildSingleHtml` does this for you: it keeps license comments (`legalComments: "eof"`), so Vibe Prefab's notice, and those of libraries such as three.js, are at the end of the built script. If you bundle with esbuild yourself, use `legalComments: "eof"` too, not `"none"`.
- **If you change Vibe Prefab's own files** and ship them, mark the files you changed.
- **Names:** the license does not let you use the name "Vibe Prefab" as the name of your product. Saying that your app is built with Vibe Prefab is fine.
