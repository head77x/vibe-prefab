# Component gallery

One form, like a Delphi demo project, that uses every stage 1-4 component of the [Delphi / C++Builder benchmark](../../docs/benchmark-delphi.md):
- a main menu, a toolbar, a status bar, a tree that picks tabs, and a resizable event log
- seven tabs: Standard, Additional, Win32, System, Data, Network, and FMX
  - Data: a customers → orders master-detail with TDBGrid, TDBNavigator, TDBEdit and friends, a filter box, and an aggregate
  - Network: HTTP and REST against a built-in demo API that works offline, a switch to the real network, and a WebSocket client
  - FMX: FMX aligns and a scaled layout; SVG shapes with effects; animations; a TViewport3D drawn by three.js; sensors; the camera; and a media player

Every event is written to the log, so you can see what each control reports.

It is a benchmark check. Its tests fail if any stage 1-4 catalog component is missing. Node-only network components (HTTP server, TCP, UDP, SMTP) cannot run in a page, so they live in the gallery's Node side (`node-things.ts`, `cli/net-demo.ts`). The browser smoke test talks to that side over real HTTP.

## Run

```bash
npm run gallery:build      # dist/component-gallery.html: one offline file, open it from file://
npm run gallery:test       # headless tests (ui-memory)
npm run gallery:smoke:web  # real Chromium from file://: typing, clicks, menus, dialogs, splitter, real HTTP (Playwright)
node examples/component-gallery/dist/net-demo.mjs  # the Node side on port 8787 (PORT=…): demo API over real HTTP with CORS, TCP and UDP echo
```

## How it is put together

- `things.ts` — every control as data. Each control Thing is a `control` component (where it goes) plus one widget component (what it is). There are also non-visual Things: timer, action list, image list, dialogs, clipboard, and popup menu.
- `components/gallery-director` — the gallery's own glue, the code a Delphi demo keeps in its form unit:
  - it logs events
  - the slider drives a progress bar
  - the tree picks a tab
  - it runs actions (dialogs, clipboard, print, grid rows)
- `web/main.ts` — the host. It picks `ui-dom` and `print`, then ticks the Program for the timer.

Menus, toolbar buttons, and push buttons all go through one `action-list`. For example, Ctrl+M runs the "message" action, and its linked button follows the action's Enabled state.
