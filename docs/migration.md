# Upgrading an app to a new Vibe Prefab version

This page is for the AI (or person) that moves an app repository from an older `vibe-prefab` tag to a newer one. It lists, version by version, what changed for apps, what breaks, and what to write instead. Work through every section between the app's current tag and the target tag, oldest first.

When something here does not fit the app, do not work around the framework in the app. Change Vibe Prefab, release a tag, and use it (see "Fix the framework, not the app" in [building-apps.md](building-apps.md)).

## How to upgrade, step by step

1. **Find the current tag.** It is in the app's `package.json`: `"vibe-prefab": "github:head77x/vibe-prefab#vX.Y.Z"`.
2. **Read every section below** from that version up to the target, and list what the app uses that changed. Search the app for the component names, actions, and types each section names (for example `rg "rich-text-editor|RichDocument|setDocument" apps`).
3. **Raise the tag** in `package.json`, run `npm install`, and commit the updated `package-lock.json`.
4. **Run `npm run typecheck`.** Removed actions and types show up as errors; fix them with the "write instead" column of each section.
5. **Change the Things** (`apps/<app>/things.ts`) where a section moves a job to another component (for example, a rich-text area is now two components on one Thing).
6. **Convert saved data** when a section changes a data shape that the app stores (for example, a rich-text document kept in storage). Convert once on load, then save in the new shape.
7. **Remove workarounds** that the new version makes unnecessary (each section says which).
8. **Run `npm test` and the app's browser smoke tests**, then build the app (`buildSingleHtml`) and open it.
9. **Update the app's own docs** (its CLAUDE.md, README) where they describe the old API.

The component pages in [components/](components/) always describe the current version: when this page and a component page differ, the component page is right.

---

## v0.4.0 → v0.5.0: serverless backends and collaboration controls

Nothing that worked in v0.4.0 breaks. New interfaces and components. Optional UI and build additions:

| New | What it does |
|---|---|
| `control.className` / `setClassName` | Extra CSS or Tailwind classes on any control; kept when the widget sets `pc-*`. |
| `button.variant` / `setVariant` | `default`, `primary`, `secondary`, `ghost`, or `danger`. |
| ui `className` on `mount` / `attrs`, and on content nodes | Same classes at the ui layer. |
| ui `getViewport` | `{ width, height, breakpoint }` with `sm` below 768 px, `md` below 1024 px, else `lg`. ui-dom sets `data-vp-breakpoint` on the page. |
| `buildSingleHtml({ css, tailwind })` | Inline a stylesheet, compiling Tailwind when the app has it installed. |
| `http-lambda` | A named API Gateway stage (`prod`) is stripped from the path; `$default` is left as it is. |

The default ui-dom theme is a SaaS look (`--vp-*` tokens, `@layer vp-base`). `--pc-*` names still resolve. New interfaces and components:

| New | What it does |
|---|---|
| [`database`](interfaces.md) | Named tables with `put`, `get`, `delete`, `query`, `scan`, and `batchWrite`. |
| [`database-memory`](components/database-memory.md) | In-memory database for tests. |
| [`database-dynamodb`](components/database-dynamodb.md) | DynamoDB database over fetch and SigV4. |
| [`storage-s3`](components/storage-s3.md) | S3 storage, plus `presign` for a time-limited URL. |
| [`http-lambda`](components/http-lambda.md) | Lambda HTTP API v2 and Function URL adapter, the Lambda counterpart of `http-server`. |
| [`auth-session`](components/auth-session.md) | Password hashes, HMAC JWTs, and tenant / role / permission checks. |
| [`email`](interfaces.md) | Send one message (`sendMail`). |
| [`email-memory`](components/email-memory.md) | Records sent mail in memory for tests and local development. |
| [`email-ses`](components/email-ses.md) | Amazon SES v2 over fetch and SigV4. |
| [`auth-otp`](components/auth-otp.md) | Email a 6-digit code and verify it; the app then signs in or signs up. Optional `sortKey`, `keyPrefix`, `sortValue`, and `htmlTemplate` keep challenges in a PK/SK table and send HTML mail. `subject` also replaces `{{code}}` and `{{minutes}}`. |
| `email` `from` | A sender may be `Name <email>`. `email-ses` keeps that form in SES `FromEmailAddress`. |
| `edit.autocomplete` / `edit.inputMode` | Drawn as the input's `autocomplete` and `inputmode` attributes. |
| [`avatar`](components/avatar.md) | Picture or initials, with a presence indicator. |
| [`toast`](components/toast.md) | Transient notification stack. |
| [`modal`](components/modal.md) | Overlay dialog or slide-over drawer that hosts child controls. |
| [`kanban-board`](components/kanban-board.md) | Columns and cards, with add, move, reorder, and select. |
| [`schedule-view`](components/schedule-view.md) | Day, week, month, and agenda views of timed and all-day events. |

`schedule-view` now also has a `3day` view, locale-aware toolbar labels, optional `calendars`, and built-in recurrence. Existing properties, actions, and stored events keep working. `onSelectEvent` still sends `{ sender, id }` and now also `occurrenceStart` and `occurrenceEnd`. Date-only `YYYY-MM-DD` values stay on that local calendar day; UTC and offset timestamps are converted with local `Date` math. Month `next` / `prev` clamp the day to the target month's last day. Set `showToolbar: false` when the app draws its own toolbar.

`modal` now lays child controls out in the dialog or drawer panel, below the title bar (56 px of container padding). A drawer fills the viewport height; on the `sm` breakpoint it is full-bleed. Place children with `align: "client"` or with `left` / `top` relative to the area under the title, as with `form`. Do not offset children to clear a separate overlay header: that header is no longer a sibling of the children.

`form` with `borderStyle: "dialog"` now keeps 44 px of top padding, matching the title bar height, so child controls no longer sit under the caption.

---

## v0.3.0 → v0.4.0: Word files from catalog parts

Nothing that worked in v0.3.0 breaks. New components, and more drawn by the rich-text editor.

| New | What it does |
|---|---|
| [`xml-codec`](components/xml-codec.md) | XML text ↔ element tree `{ name, attrs, children }` (parse, write). |
| [`ooxml-package`](components/ooxml-package.md) | The packaging that .docx, .xlsx, and .pptx share: zip-codec's files ↔ `{ parts, rels }` (read, write). |
| [`docx-codec`](components/docx-codec.md) | Word's XML ↔ the rich-text tree (decode, encode). |
| [`ole-doc-reader`](components/ole-doc-reader.md) | A Word 97–2003 `.doc` → the rich-text tree (decodeDoc). Read only. |

- **Open a .docx:** `zip-codec` unpack → `ooxml-package` read → `docx-codec` decode → `document-tree` load. Keep the package that read answered.
- **Save a .docx:** `document-tree` get → `docx-codec` encode `{ tree, package }` (the package you opened, so comments, footnotes, themes, and properties stay) → `ooxml-package` write → `zip-codec` pack → `file-download` downloadBytes.
- **Open a .doc:** `ole-doc-reader` decodeDoc → `document-tree` load. Save it as .docx as above, with no package.
- **The tree carries more:** `image` nodes (a picture, one character wide) beside `run` nodes, paragraph layout on `block` (`align`, `spaceBefore`, `spaceAfter`, `line`, `lineRule`, `indentLeft`, `indentRight`, `indentFirst`, `pageBreakBefore`, `listLevel`), cell `colSpan`, `vMerge`, `shading`, `borders`, table `borders` and `width`, root `page` and `media`, and top-level `header` / `footer` nodes. `rich-text-editor` draws the page and keeps the rest.
- **ui:** an element with `data-char` (a line break, a picture) counts as one character in `setSelection` / `getSelection` offsets. A component that draws its own text with `<br>` or pictures marks them so.

If the app used `ooxml-codec` from an unreleased branch (it was never in a tag), replace it:

| Before (ooxml-codec, unreleased) | Write instead |
|---|---|
| `decodeDocx({ bytes })` → `{ document }` | zip-codec `unpack({ bytes })` → ooxml-package `read({ files })` → docx-codec `decode({ package })` → `{ tree }` |
| `encodeDocx({ document })` → `{ bytes }` | docx-codec `encode({ tree, package })` → ooxml-package `write({ package })` → zip-codec `pack({ entries: files })` → `{ bytes }` |
| `document.headers` / `footers` | `header` / `footer` nodes at the end of the root's children, `props.kind` = `default`, `first`, or `even` |
| `document.preservedParts` / `preservedRels` | gone: pass the opened package to `encode` instead |
| `decode` answers `{ document }` on `ole-doc-reader` (unreleased) | `decodeDoc` answers `{ tree }` |

---

## v0.2.0 → v0.3.0: rich text is a document-tree and a rich-text-editor

**This version breaks apps that use `rich-text-editor`.** In v0.2.0 it kept its own document, undo history, block styles, and tables. Now a rich-text area is two components on one Thing: `document-tree` keeps the text and its undo, and `rich-text-editor` only types (caret, typing, IME input, Backspace and Enter, paste, inline marks).

### The Thing

Before (v0.2.0):

```ts
program.addThing({ id: "page", components: [
  use("control", Control, { align: "client" }),
  use("editor", RichTextEditor, { value: savedDocument, placeholder: "Type here", onChange: { thing: "app", component: "director", action: "onText" } }),
] });
```

After (v0.3.0 on):

```ts
program.addThing({ id: "page", components: [
  use("control", Control, { align: "client" }),
  use("document", DocumentTree, {
    root: { id: "root", type: "doc", children: [{ type: "block", props: { style: "paragraph" } }] },
    listeners: [{ component: "editor" }, { thing: "app", component: "director" }],   // the director hears onChanged
  }),
  use("editor", RichTextEditor, { placeholder: "Type here" }),   // finds the tree at { component: "document" }
] });
```

The editor must be in the document-tree's `listeners`, or it never draws the text.

### Actions and properties

| v0.2.0 `rich-text-editor` | Write instead |
|---|---|
| `value` (property) | document-tree `root` (property), or `load({ tree })` |
| `setDocument({ document })` | document-tree `load({ tree })` (convert the document first, below) |
| `getDocument()` → `{ document, text }` | document-tree `get()` → `{ node }` (the tree) |
| `onChange` → `{ document, text, selection }` | document-tree `listeners` hear `onChanged({ tree, canUndo, canRedo, selection? })` |
| `historyLimit` | document-tree `historyLimit` |
| `undo()` / `redo()` | document-tree `undo()` / `redo()` (the caret goes back too). Ctrl+Z in the editor already does this |
| `setBlock({ type: "heading", level })` | editor `getSelection()` → `{ nodes }`, then document-tree `apply({ ops: nodes.map((id) => ({ op: "update", id, props: { style: "heading", level } })) })` |
| `setBlock({ type: "list", ordered })` | the same, with `props: { style: ordered ? "number" : "bullet" }` |
| `setBlock({ type: "paragraph" })` | the same, with `props: { style: "paragraph" }` |
| `insertTable({ rows, columns })` | document-tree `apply` with `{ op: "insert", parent: "root", index, node: { type: "table", children: rows × { type: "row", children: columns × { type: "cell" } } } }`; `index` is just after the block that `getSelection().nodes[0]` names |
| `editTable({ op: "insertRow" })` | `apply` `insert` a `row` (with as many `cell`s as the others) into the table node |
| `editTable({ op: "deleteRow" })` | `apply` `remove` the row's id |
| `editTable({ op: "insertColumn" / "deleteColumn" })` | `apply` `insert` / `remove` one `cell` in every row |
| `insertText`, `deleteText`, `applyFormat`, `toggleFormat`, `setSelection`, `setReadOnly`, `placeholder`, `readOnly` | unchanged (they answer `{ error }` only on failure now) |
| `getSelection()` → `{ anchor, focus }` | the same, plus `nodes`: the ids of the blocks and cells it covers |

Find a node's parent and index (for table edits and "insert after") in the tree that `get` or `onChanged` gives.

### Saved documents

A v0.2.0 snapshot (`{ blocks: [...] }`) is not a tree. Convert it once when the app loads it, then save the tree from document-tree `get`:

```ts
import type { NewNode } from "vibe-prefab/components/document-tree/index.js";

type OldRun = { text: string; [mark: string]: unknown };
type OldBlock =
  | { type: "paragraph"; runs: OldRun[] }
  | { type: "heading"; level: number; runs: OldRun[] }
  | { type: "list"; ordered: boolean; items: { runs: OldRun[] }[] }
  | { type: "table"; rows: { cells: { runs: OldRun[] }[] }[] };

const runs = (list: OldRun[]): NewNode[] => list.filter((r) => r.text).map((r) => ({ type: "run", props: { ...r } }));

/** A v0.2.0 rich-text snapshot as a v0.3.0 rich-text tree. */
export function treeFromV2(doc: { blocks: OldBlock[] }): NewNode {
  const children: NewNode[] = [];
  for (const b of doc.blocks) {
    if (b.type === "paragraph") children.push({ type: "block", props: { style: "paragraph" }, children: runs(b.runs) });
    else if (b.type === "heading") children.push({ type: "block", props: { style: "heading", level: b.level }, children: runs(b.runs) });
    else if (b.type === "list") for (const item of b.items) children.push({ type: "block", props: { style: b.ordered ? "number" : "bullet" }, children: runs(item.runs) });
    else children.push({ type: "table", children: b.rows.map((row) => ({ type: "row", children: row.cells.map((cell) => ({ type: "cell", children: runs(cell.runs) })) })) });
  }
  return { id: "root", type: "doc", children: children.length > 0 ? children : [{ type: "block", props: { style: "paragraph" } }] };
}
```

This is one-time app code for the app's own saved files; delete it once no old files remain.

### ui-dom and ui-memory

- `listen({ …, preserveComposition: true })` now owns IME input for the element: while a composition runs, the element's listeners hear only `compositionstart`, `compositionupdate`, and `compositionend`; `compositionend` carries the committed text as `value` and the caret where the composition began as `data.slot` / `data.offset`; a repeated `insertText` right after it is dropped; and `content` and `setSelection` wait until the composition ends. **Remove** any composition bookkeeping an app component did itself (a "composing" flag, skipping the next insertText).
- `beforeinput` events carry `inputType`, and a paste or drop brings its plain text as `value`.
- ui-memory follows the same rules, so tests can dispatch `compositionstart`, `beforeinput` with `inputType`, and `compositionend` with `value`.
- `dispatch` takes `inputType`, and builds real composition and input events in ui-dom.

### document-tree

- `apply({ ops, selection: { before, after } })` keeps a selection with the step; listeners get `selection` (after now and on redo, before on undo). Apps that do not send one see no change.

---

## v0.1.1 → v0.2.0: new parts for offline documents

Nothing breaks.

- New: `zip-codec` (pack, unpack), `rich-text-editor` (replaced in v0.3.0: if you adopted it in v0.2.0, follow the v0.3.0 section).
- `file-download`: `downloadBytes({ name, bytes, type })` saves binary files (a .docx, an image) without a text charset.
- `clipboard`: `setRichContent({ html, text })` and `getRichContent()` copy HTML and plain text together.
- ui: `setSelection` / `getSelection` place and read a caret by text slot (`data-slot`).

---

## v0.1.0 → v0.1.1: browser fixes and data features

Nothing breaks. Remove these workarounds if the app has them:

- **List check boxes and double-clicks now work in browsers** (ui-dom delivers the `data-*` of the clicked element and its parents, and redraws content in place). Replace stand-in buttons with the `list-box` check boxes and `onDblClick`.
- **`dataset` takes `where`** in `getRecords` and `aggregate`, and deletes with `deleteWhere`; replace app code that filtered, counted, or deleted records itself.
- **`list-box` `setItems({ items, checked })`** sets check states in one call; replace loops of `setChecked`.
- The AI docs (`llms.txt`, `docs/`) ship in the package from this version on.
