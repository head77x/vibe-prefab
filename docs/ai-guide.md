# Building apps with Vibe Prefab: a guide for AI assistants

Read this first, then [components.md](components.md) to pick components, then each picked component's page in [components/](components/) (`components/<name>.md`). Together they are everything you need to assemble an app; you should not have to open component source code. The same content in one file: [`llms-full.txt`](../llms-full.txt).

## Why this exists

Vibe coders hand their coding to AI, and the AI writes the same code again and again: a position, a timer, a collision check, a list box, a key-value store. Every rewrite spends tokens and brings new bugs. Vibe Prefab applies the legacy of object-oriented programming to that problem. Reusable code is gathered once into tested **components**, and the AI builds a service by **choosing and combining** them instead of writing them. Less code to write means fewer tokens per app and more reliable results.

So your job is to assemble, not to write: find the components that cover the need, put them on Things, set their properties, and wire them together by address. Write new code only for what is truly specific to the app.

## The model in one minute

- A **Component** is a class with **properties** (public fields, each with a default) and **actions** (public methods that take one payload object and return nothing).
- A **Thing** is an id plus a list of components, each under a **key**: `{ id: "ship", components: [use("transform", Transform, { y: -9 }), use("velocity", Velocity, { vy: 2 })] }`.
- A **Program** runs Things. All communication is messages through its FIFO queue: a component asks another to run an action (`this.send(address, action, payload)`). Nothing returns a value across components.
- An **Address** is `{ thing?, component }`: a Thing id (omit it for the same Thing) and a component key. Components find their partners through Address properties with sensible defaults, so if you use the expected keys, most wiring is automatic. Each component's expected place is in [components.md](components.md) ("Put it at").
- To **read** a value, send a request that carries a reply: `this.send(target, "getPose", { reply: this.replyTo("onPose") })`; the target answers by calling your `onPose(payload)`. Failures answer `{ error }`. `this.replyTo("onPose", context)` adds `context` (any value, such as which item you asked about) to the answer's payload, so `onPose({ ..., context })` knows what it answers.
- **Events** are `Handler` properties (`onClick`, `onChange`…). Set one to `{ thing, component, action }` and the event's payload is sent to that action. Types: `Address`, `ResolvedAddress` (`{ thing, component }`, both set), `Reply`, and `Component` come from `vibe-prefab/framework/component.js`; `Handler` from `vibe-prefab/interfaces/ui.js`.
- **Lifecycle**: `start()` once, `update(dt)` every tick, `destroy()` at the end. The Program calls them.
- **Interfaces** (`ui`, `renderer`, `storage`, `database`, `email`, `input`, `audio`, `physics`, `http`, `llm`, `stage`) have interchangeable implementations. The host entry picks one per platform (`ui-dom` in the browser, `ui-memory` in tests); nothing else changes. See [interfaces.md](interfaces.md).

## Recipe: from an idea to a running app

1. **Name the app and its parts.** List what the user sees and what happens (screens, controls, objects, data, I/O).
2. **Map each part to catalog components.** Search [components.md](components.md) by name and by tag. A UI control is a Thing with `control` (position, size, alignment, parent) plus the widget (`button`, `label`, `edit`, `list-box`…). A moving object is `transform` + `velocity` + a renderer component. Data is `storage-*` + `dataset` or `document-tree`. Prefer an existing component even if it needs a property set; only what is specific to this app becomes a new component.
3. **Write the app's own components** (usually one or two: the app's flow or rules). Put them in `apps/<app>/components/<name>/index.ts`, follow the rules below, and generate `component.json` with `npm run manifest -- apps/<app>/components/<name>`.
4. **Assemble in `apps/<app>/things.ts`** as data: a function that builds the Program from Things and takes the platform components (ui, storage, renderer…) as parameters, so tests can pass memory implementations.
5. **Write the host entry** (`apps/<app>/web/main.ts`): pick the platform components, build the Program, and call `program.tick(dt)` every animation frame.
6. **Test headlessly** (`apps/<app>/test/app.test.ts`): build the Program with `ui-memory`, `storage-memory`, `renderer-memory`; send messages; `await program.whenIdle()`; check with reply calls (for example `ui-memory`'s `inspect`). `createTestProgram()` from `vibe-prefab/framework/testing.js` gives a Program with a recording probe and `request`/`replyTo` helpers. Check your own components against their manifests with `checkComponent`. See [Testing like the person](#testing-like-the-person) below.
7. **Build one HTML file** with `buildSingleHtml({ entry, template, outfile, offline?, css?, tailwind? })` from `vibe-prefab/tools/single-html.mjs`. The template is an HTML file with `<script>/*APP_SCRIPT*/</script>` where the bundle goes. The page works from `file://`. Optional `css` (a CSS file) is bundled and inlined at `/*APP_STYLE*/` or before `</head>`. `tailwind: true` (or `{ input, content }`) compiles Tailwind when the app repository has `tailwindcss` / `@tailwindcss/cli`; see [building-apps.md](building-apps.md). With `offline: { name, shortName?, themeColor?, backgroundColor?, icons?: [{ src, sizes, type? }], files? }` it also writes `sw.js` and `<name>.webmanifest` beside the HTML (the template then needs a `</head>`), and the host entry adds an `offline-shell` Thing when the page is served over http(s), so the page opens again without a network. `files` lists more files for the worker to keep, such as the icons.
8. **Check it in a real browser.** `ui-memory` does not run the DOM, so a smoke test that opens the built HTML in a browser (Playwright, from `file://`) catches what headless tests cannot: real clicks, focus, and double-clicks.

The app template (`templates/app` in the Vibe Prefab repository) has all of these files for a small app; copy its shape.

## A complete small example

```ts
// apps/hello/things.ts
import { Button } from "vibe-prefab/components/button/index.js";
import { Control } from "vibe-prefab/components/control/index.js";
import { Label } from "vibe-prefab/components/label/index.js";
import { type ComponentSpec, Program, use } from "vibe-prefab/framework/program.js";
import { ClickCounter } from "./components/click-counter/index.js";

export function createHelloProgram(options: { ui: ComponentSpec }): Program {
  const program = new Program();
  program.addThing({ id: "ui", components: [options.ui] }); // controls find the ui at ui/ui by default
  program.addThing({ id: "title", components: [use("control", Control, { left: 16, top: 16, width: 280, height: 28 }), use("label", Label)] });
  program.addThing({ id: "add", components: [
    use("control", Control, { left: 16, top: 52, width: 140, height: 32 }),
    use("button", Button, { caption: "Click me", onClick: { thing: "counter", component: "counter", action: "increment" } }),
  ] });
  program.addThing({ id: "counter", components: [use("counter", ClickCounter, { label: { thing: "title", component: "label" } })] });
  return program;
}
```

```ts
// apps/hello/components/click-counter/index.ts: the only code specific to this app
import { type Address, Component } from "vibe-prefab/framework/component.js";

/** Counts clicks and shows the count on a label. */
export class ClickCounter extends Component {
  /** How many times the button was clicked. */
  count = 0;
  /** The label that shows the count. */
  label: Address = { thing: "title", component: "label" };

  start(): void {
    this.#show();
  }

  /** Adds one to the count. */
  increment(): void {
    this.count += 1;
    this.#show();
  }

  #show(): void {
    this.send(this.label, "setCaption", { caption: `Clicked ${this.count} times` });
  }
}
```

```ts
// apps/hello/web/main.ts: the host entry
import { UiDom } from "vibe-prefab/components/ui-dom/index.js";
import { use } from "vibe-prefab/framework/program.js";
import { createHelloProgram } from "../things.js";

const program = createHelloProgram({ ui: use("ui", UiDom, { root: document.getElementById("app") }) });
let last = performance.now();
requestAnimationFrame(function frame(now) {
  program.tick(Math.min((now - last) / 1000, 0.25));
  last = now;
  requestAnimationFrame(frame);
});
```

## Combining components: a rich-text editor

A word-processor area is two catalog components on one Thing, not one big component:

```ts
program.addThing({ id: "page", components: [
  use("control", Control, { align: "client" }),
  use("document", DocumentTree, { root: { id: "root", type: "doc", children: [{ type: "block", props: { style: "paragraph" } }] }, listeners: [{ component: "editor" }] }),
  use("editor", RichTextEditor, { placeholder: "Type here" }),
] });
```

- `document-tree` holds the text and the undo history. Its tree is `block { style: "paragraph" | "heading" | "bullet" | "number", level }` and `table > row > cell`, each holding `run { text, bold, italic, underline, strike, color, background, fontFamily, fontSize }`.
- `rich-text-editor` does what nothing else can: the caret, typing, Korean and other IME input, Backspace and Enter, paste, and inline marks (`applyFormat`, `toggleFormat`). Each edit goes to the document-tree as one step with the caret before and after, so `undo` and `redo` put the caret back.
- Everything else is the document-tree's own actions. A toolbar asks the editor's `getSelection` for `nodes` (the blocks and cells under the caret), then sends `apply` with `update` ops (`{ style: "heading", level: 2 }`, `{ style: "bullet" }`) or `insert` / `remove` ops for a table, its rows, and its cells. Open a file with `load`, save the snapshot from `get`, and wire Undo and Redo buttons to `undo` and `redo`.
- A Word file is three more catalog parts, one job each: `zip-codec` (the ZIP), `ooxml-package` (the parts and relationships that .docx, .xlsx, and .pptx share), and `docx-codec` (Word's XML to and from this tree). To open: `zip-codec` unpack → `ooxml-package` read → `docx-codec` decode → document-tree `load`. To save: document-tree `get` → `docx-codec` encode (give it the package you opened, so comments, footnotes, and properties stay) → `ooxml-package` write → `zip-codec` pack → `file-download` `downloadBytes`. Pictures, paragraph layout, merged cells, page setup, and header and footer nodes ride in the tree; the editor draws the page. `xml-codec` reads and writes any other XML.

## Testing like the person

`ui-memory`'s `dispatch` sends an event to a control as if the person did it, and `inspect` answers what the control shows. Ask with a reply, as for any value:

```ts
// The Things under test with ui-memory as the ui (or your app's Program with a Probe Thing added, as the template's test does).
const t = createTestProgram([{ id: "ui", components: [use("ui", UiMemory)] }, ...appThings]);
const UI = { thing: "ui", component: "ui" };
t.program.send(UI, "dispatch", { id: "add", event: "click" });                                   // a button (the id is the Thing id)
t.program.send(UI, "dispatch", { id: "name", event: "input", value: "Milk" });                    // typing in an edit
t.program.send(UI, "dispatch", { id: "name", event: "keydown", key: "Enter" });                   // Enter: the edit's onSubmit
t.program.send(UI, "dispatch", { id: "list", event: "click", data: { index: "2" } });             // a list-box row
t.program.send(UI, "dispatch", { id: "list", event: "click", data: { index: "2", check: "" } });  // that row's check box
t.program.send(UI, "dispatch", { id: "list", event: "dblclick", data: { index: "2" } });          // a double-click
t.program.send(UI, "dispatch", { id: "filter", event: "change", data: { index: "1" } });          // a radio-group item
t.program.send(UI, "dispatch", { id: "dialog", event: "click", data: { button: "OK" } });         // a message-dialog button
await t.request(UI, "inspect", { id: "title", reply: t.replyTo("seen") });
// t.payloads("seen")[0].element: { tag, attrs, text, nodes, value, checked, layout, ... }; text is what a label
// or button shows, nodes the content tree ({ tag, attrs?, text?, children? }), such as a list's <li> rows.
```

## Program API

| Call | What it does |
|---|---|
| `new Program({ onError?, onUndelivered? })` | Create a program |
| `program.addThing({ id?, tags?, components })` | Add a Thing; returns its id |
| `program.registerPrefab(name, { tags?, components })` | A Thing template; components create copies with `this.spawn(name, { id?, overrides? })` |
| `program.send({ thing, component }, action, payload)` | Send a message from outside (host entry, tests) |
| `program.tick(dt)` | One step: start new components, `update(dt)` all, deliver messages, destroy marked Things |
| `await program.whenIdle()` | Wait until the queue is empty and deferred I/O is done (tests) |
| `program.destroyThing(id)`, `program.thingIds()`, `program.end()` | Remove a Thing, list Things, stop and call every `destroy` |
| `use(key, Class, props)` | A typed component entry for a Thing |

Inside a component: `this.send`, `this.broadcast(action, payload)` (every component on the same Thing that has the action), `this.replyTo(action, context?)`, `this.reply(reply, payload)`, `this.spawn`, `this.destroyThing(id?)`, `this.destroyTagged(tag)`, `this.setTimeScale(scale)`, `this.defer(promise)`, and the getters `this.thingId` and `this.componentKey`.

## Rules for components you write

- Properties are public fields with defaults; everything else is `#private`. Every public field and method is the contract, and must match `component.json` (generate it; do not write it by hand).
- Actions take one payload object and return `void`. Do not name an action `start`, `update` or `destroy`; a property-setting action is `setProps`, not `update`.
- Talk to other components only by `send`. Keep no references to them; take dependencies as `Address` properties with defaults.
- Read values with reply calls; answer failures with `this.reply(reply, { error })`.
- Platform I/O (DOM, files, network, rendering, sound) goes through an interface component, never directly from app logic.
- **One module, one code**: if a catalog component almost fits, ask for it to be extended in Vibe Prefab; do not copy it into the app as a variant.
- **Fix the framework, not the app.** When an app meets a bug or a missing feature in Vibe Prefab, fix it in Vibe Prefab, never around it in the app: no stand-in control for one that does not work (a button instead of a broken check box), no app code doing what a component should (counting what a dataset cannot), and no copied framework code. Fix the component with a test that catches the bug (a browser smoke test when only a browser shows it), or extend the component for the new use; release a new tag; raise the app's `vibe-prefab` tag; and the app uses the fixed feature as intended. If an app truly cannot wait, agree a temporary workaround with the person first, note the framework fix it waits for, and remove it as soon as the tag is out.
- **Upgrade by [migration.md](migration.md).** An app on an older tag moves to a newer one by doing every section of [migration.md](migration.md) from its tag to the new one. When the framework's API changed, change the app to fit it; do not ask the framework to keep the old API.

## Mistakes to avoid

- Testing only headlessly. `ui-memory` takes the data you dispatch at its word; only a browser shows that a real click on a control produces that data. Keep one browser smoke test per app.

- Inventing component names, actions, or properties. Use only what the component pages in [components/](components/) list; check the exact names.
- Putting a platform component under a different key or Thing than the others expect (the `ui` must be at Thing `ui`, key `ui`, unless you change every control's `ui` property). "Put it at" in [components.md](components.md) tells you where.
- Expecting a return value from `send`. Ask with `reply: this.replyTo("onX")` and handle `onX`.
- Forgetting to call `program.tick(dt)` from the host: nothing updates, and timers do not run.
- Mixing Node-only components (`platform: node`, such as `tcp-server`, `storage-fs`) into a browser bundle. Keep them in separate Things files for the Node side.
- Bundling with esbuild yourself and dropping license comments: use `legalComments: "eof"` so Vibe Prefab's Apache 2.0 notice stays in what you ship.
