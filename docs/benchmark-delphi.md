# Benchmark: Delphi and C++Builder components

Vibe Prefab's UI components are benchmarked against the component palette of Delphi and C++Builder (VCL, with notes for FireMonkey). Both products share the same component library, so one table covers both. This document maps each Delphi component to the Vibe Prefab component and Thing that does the same job. It also says what is left out and why.

The work has four stages:

| Stage | Scope | Status |
|---|---|---|
| 1 | UI foundation, Standard / Additional / Win32 / Windows 10 controls, system and dialog components | **done** |
| 2 | Data access and data-aware controls (TDataSet family, TDBGrid, TDBEdit…, LiveBindings-style binding) | **done** (in-memory datasets; SQL is planned after stage 3) |
| 3 | Network: HTTP / REST / WebSocket clients (all platforms); Indy-style HTTP server, TCP, UDP, SMTP (Node only) | **done** |
| 4 | FireMonkey: layouts, shapes, effects, animations, 3D viewport, sensors, camera, media | **done** |

## How a Delphi control becomes a Thing

In Delphi a control is one object with inherited behaviour (TControl → TWinControl → TButton). In Vibe Prefab a control is a **Thing** made of two components:

- **`control`** is what every TControl has: Parent, Left / Top / Width / Height, Align, Visible, Enabled, Hint, and style overrides (Color, Font).
- **A widget component** says what the control is: `button`, `edit`, `grid`…

```ts
{ id: "btnSave", components: [
  use("control", Control, { parent: "main", left: 16, top: 16, width: 120, height: 32 }),
  use("button", Button, { caption: "Save", onClick: { thing: "actions", component: "actions", action: "execute", payload: { name: "save" } } }),
] }
```

- **Events.** Delphi's `OnClick := Form1.Button1Click` becomes a *handler property*. A handler is an address, plus an optional action name and payload. The event is sent as a message, as every call in Vibe Prefab is. Every event payload carries `sender` (the Thing id), like Delphi's `Sender`.
- **Reading values.** Delphi reads `Edit1.Text` directly. In Vibe Prefab a component asks with a reply call (`getText`, `getSelected`, `getCell`…). Most of the time it does not need to ask, because the event already carries the value.
- **Drawing.** Widgets never touch the DOM. They send element trees and layout to the **`ui` interface**:
  - `ui-dom` draws real HTML elements and ships a default theme after Palantir's Blueprint design system (light and dark; `colorScheme` fixes one).
  - `ui-memory` records the tree for headless tests.
- **Layout.** The same VCL rules apply in both: Align top, then bottom, then left, then right, then client. Containers can also flow, grid, stack, or show one card at a time.
- **Coverage tests.** The gallery app (`examples/component-gallery`) uses every stage 1-4 component:
  - The Data tab holds stage 2, the Network tab holds stage 3, and the FMX tab holds stage 4.
  - The Node-only network components are in the gallery's Node side.
  - The tests fail if one is not used.

## Stage 1 mapping

### Standard

| Delphi / C++Builder | Vibe Prefab | Notes |
|---|---|---|
| TForm | `form` (+ `control`) | Caption, BorderStyle (`dialog` / `none`), Close with ModalResult, ShowModal, KeyPreview + OnKeyDown |
| TFrame | a prefab (`ThingSpec` reused with overrides) | Frames are reusable Thing groups, not a component |
| TLabel, TStaticText, TLinkLabel | `label` | Alignment, Layout, WordWrap; `href` makes it a link label |
| TEdit, TMaskEdit, TLabeledEdit | `edit` | `mask` (0 / L / A / ? slots), `label` + `labelPosition`, PasswordChar is `kind: "password"` |
| TMemo, TRichEdit (plain text) | `memo` | Lines.Add is `append`; rich text formatting is not included |
| TButton, TBitBtn, TSpeedButton | `button` | Glyph is `icon` or Images + ImageName; Flat, AllowAllUp / Down is `toggle` / `down`; Default / Cancel; ModalResult |
| TCheckBox | `check-box` | |
| TRadioButton | `radio-button` | `group` replaces the parent-based grouping |
| TRadioGroup | `radio-group` | Items, ItemIndex, Columns |
| TListBox | `list-box` | MultiSelect with Ctrl / Shift, arrow keys |
| TComboBox | `combo-box` | Style `dropDownList` or `dropDown` (typed text, suggestions) |
| TScrollBar | `slider` | |
| TGroupBox | `panel` with `frame: "group"` | |
| TPanel | `panel` | BevelOuter is `frame` (`raised`, `lowered`, `single`) |
| TMainMenu, TPopupMenu, TMenuItem | `menu` | `kind: "main"` or `"popup"`; submenus, ShortCut, Checked, Enabled, separators (`-`) |
| TActionList, TActionManager, TAction | `action-list` | Execute, Enabled / Visible / Hint / Checked, ShortCut; linked controls follow the action |

### Additional

| Delphi / C++Builder | Vibe Prefab | Notes |
|---|---|---|
| TBitBtn, TSpeedButton | `button` | See Standard |
| TMaskEdit, TLabeledEdit | `edit` | See Standard |
| TStringGrid, TDrawGrid (text), TValueListEditor | `grid` | Editing (double-click, F2, Enter), RowSelect, sortable headers; a value list editor is a two-column editable grid |
| TImage | `image` | Stretch / Proportional / Center are `stretch`; Picture from Images + ImageName |
| TShape, TBevel | `shape` | Rectangle, round rect, ellipse, circle, square, line, frame (bevel) |
| TScrollBox | `panel` with `scroll` | |
| TCheckListBox | `list-box` with `checkboxes` | OnClickCheck |
| TSplitter | `splitter` | Resizes the target control; `invert` is for right and bottom aligned targets |
| TStaticText | `label` | |
| TControlBar, TActionToolBar | `button-group` | |
| TColorBox, TColorListBox | `color-picker` | |
| TCategoryButtons, TButtonGroup | `button-group` | `category` headings, vertical orientation |
| TFlowPanel, TGridPanel | `panel` with `layout: "flow"` / `"grid"` | |
| TStackPanel (10.3+) | `panel` with `layout: "stack"` | |
| TCardPanel (10.3+) | `panel` with `layout: "cards"` | ActiveCardIndex is `setActiveCard`, OnCardChange |
| TApplicationEvents | the form's `onKeyDown`, root `listen` | Partly: only keyboard preview |

### Win32 and Windows 10

| Delphi / C++Builder | Vibe Prefab | Notes |
|---|---|---|
| TTabControl, TPageControl + TTabSheet, TTabSet | `tabs` | Child controls are the pages |
| TImageList, TImageCollection, TVirtualImageList | `image-list` | Named pictures (URLs, data URLs, or emoji) |
| TTrackBar | `slider` | |
| TProgressBar | `progress` | Position, Step / StepIt, StepBy, marquee style |
| TActivityIndicator | `progress` with `style: "spinner"` | |
| TUpDown, TSpinEdit, TNumberBox | `edit` with `kind: "number"` | min, max, step |
| THotKey | — | Shortcuts are written as text ("Ctrl+S") in menus and actions instead |
| TDateTimePicker, TDatePicker, TTimePicker | `date-picker` | `kind`: date, time, datetime; ISO values |
| TMonthCalendar, TCalendarView | `calendar` | Month view with arrows; FirstDayOfWeek; day and month names |
| TTreeView | `tree-view` | Paths ("0/2/1") name nodes; expand / collapse / full expand; add, remove |
| TListView (vsReport), THeaderControl | `grid` with `rowSelect` and `sortable` | |
| TListView (vsList / vsIcon) | `list-box` with `icons` | |
| TStatusBar | `status-bar` | Panels or SimpleText |
| TToolBar + TToolButton | `button-group` | tbsCheck, Grouped, separators, ShowCaptions, Wrapable |
| TToggleSwitch | `check-box` with `kind: "switch"` | |
| TSearchBox | `edit` with `kind: "search"` | OnInvokeSearch is `onSubmit` |
| TSplitView, TRelativePanel | `panel` + `control` align | Covered by align and panel layouts |

### System and dialogs

| Delphi / C++Builder | Vibe Prefab | Notes |
|---|---|---|
| TTimer | `timer` | Interval (ms), Enabled, OnTimer; counts Program time |
| TPaintBox, TCanvas | `paint-box` | OnPaint asks for drawing commands; OnMouseDown / Move / Up |
| Clipboard | `clipboard` | System clipboard when allowed, otherwise in-Program |
| ShowMessage, MessageDlg, InputBox, InputQuery, TTaskDialog | `message-dialog` | The answer comes back to a reply: `{ button, value }`; requests wait their turn |
| TFindDialog, TReplaceDialog | `find-dialog` | Reports what to find and replace; the handler searches |
| TOpenDialog, TOpenPictureDialog, TFileOpenDialog | `file-pick` (existing) | |
| TSaveDialog, TFileSaveDialog | `file-download` (existing) | |
| TColorDialog | `color-picker` | |
| TPrinter, TPrintDialog, TPrinterSetupDialog | `print` | The browser's print dialog, including "Save as PDF" |
| TFontDialog, TPageSetupDialog | — | Browsers have no font or page set-up dialog. Fonts are a `control` style |

## Stage 2 mapping: data

A dataset is a Thing with a `dataset` component. A data-aware control is a normal control Thing with a `data-link` component added: TDBEdit is `control` + `edit` + `data-link`. Data-aware controls are not separate components (one module, one code). The link subscribes to the dataset, and the dataset tells it about every change. This works like TDataSource and TDataLink, and like LiveBindings' TLinkControlToField. The widget's change event goes to the link (`changed`, or `edited` for grid cells), and the link turns it into `setField`, `goto`, or a navigation action.

| Delphi / C++Builder | Vibe Prefab | Notes |
|---|---|---|
| TDataSet, TFDMemTable, TClientDataSet | `dataset` | Records in memory with a cursor |
| TFieldDef, TField | `dataset.fields` | type (string, number, boolean, date), label, required, size, min / max, readOnly, default |
| First / Prior / Next / Last / MoveBy / RecNo / Locate | `first`, `prior`, `next`, `last`, `moveBy`, `goto`, `locate` | Locate supports partial and case-insensitive matching |
| Append / Insert / Edit / Post / Cancel / Delete | the same actions | AutoEdit through `setField`. Moving the cursor posts first. A refused post (validation) reports through `onError` |
| Filter / Filtered | `filter`, `setFilter` | Delphi syntax: `=`, `<>`, `<`, `>`, `like` (`%`, `_`), `is [not] null`, `and` / `or` / `not`, parentheses |
| IndexFieldNames | `indexFieldNames`, `setIndex` | `"Country;Amount:D"` |
| MasterSource / MasterFields | `master`, `masterFields`, `detailFields` | New detail records get the master key |
| TAggregateField, aggregates | `aggregate` | sum, avg, min, max, count over the view |
| AfterScroll / AfterPost / AfterDelete / OnPostError | `onAfterScroll`, `onAfterPost`, `onAfterDelete`, `onError` | |
| SaveToFile / LoadFromFile | `storage` + `storageKey` | Any storage component (IndexedDB, files, memory), saved as JSON after every post and delete |
| TDataSource, TDataLink | `data-link` (subscription) | |
| TDBEdit, TDBMemo, TDBText | `edit` / `memo` / `label` + `data-link` | |
| TDBCheckBox, TDBComboBox, TDBRadioGroup (Values) | `check-box` / `combo-box` / `radio-group` + `data-link` | `values` maps radio items to stored values |
| TDBGrid | `grid` + `data-link` | `columns` picks the fields and labels become titles. Cell edits post. Read-only fields refuse edits. Insert shows a new row |
| TDBNavigator | `button-group` + `data-link` (`kind: "navigator"`) | Buttons enable by state, BOF, and EOF |
| TDBListBox | `list-box` + `data-link` | |
| TDBImage | `image` + `data-link` | The field holds a URL or data URL |
| TDBDateTimePicker (FMX / third party) | `date-picker` + `data-link` | |
| LiveBindings TBindSourceDB, TLinkControlToField, TLinkGridToDataSource | `data-link` | The same component |

Left out of stage 2, to come later:
- **SQL** (TFDConnection, TFDQuery). This needs a `database` interface with SQLite: built-in `node:sqlite` on Node, and sql.js (about 1 MB of WASM) in the browser. It is planned after stage 3.
- **TDBLookupComboBox / lookup fields.**
- **Calculated fields.**
- **TDBChart.**
- **TDBCtrlGrid.**

## Stage 4 mapping: FireMonkey

FireMonkey reuses the same Things. It extends the shared pieces instead of adding near copies:
- **The `ui` interface and `control`** learn FMX alignment and transforms.
- **`shape`** becomes a full vector shape.
- **The 3D renderer components from the shooter** draw a TViewport3D.
- **New components** cover effects, animations, sensors, the camera, and media.

| Delphi / C++Builder (FMX) | Vibe Prefab | Notes |
|---|---|---|
| TControl.Align: Center, Fit, Contents, Scale (alScale) | `ui` interface Align + `control.align` | Added to both ui implementations and to the conformance tests |
| TControl.Margins | `control.margins` | Space around aligned controls |
| TControl.Anchors | `control.anchors` + `right` / `bottom` | Keep a distance to the right or bottom edge, or stretch |
| RotationAngle, Scale, Opacity | `control.rotationAngle`, `scale`, `opacity`, `setTransform` | CSS `rotate` / `scale` around the center |
| TLayout, TGridLayout, TFlowLayout, TGridPanelLayout | `panel` (`layout`: absolute / grid / flow / stack) | |
| TScaledLayout | a child with `align: "scale"` | Its design size is drawn scaled to fit |
| TRectangle, TRoundRect, TEllipse, TCircle, TLine | `shape` (SVG) | Brush color or linear gradient, Stroke color, thickness, and dash |
| TArc, TPie | `shape` `"arc"` / `"pie"` | startAngle and sweepAngle, clockwise from 3 o'clock |
| TPath | `shape` `"path"` | SVG path data, viewBox, WrapMode fit or stretch |
| TText | `shape` `"text"` | Font size and weight, alignment, gradient fill, outline |
| TShadowEffect, TGlowEffect, TInnerGlowEffect, TBlurEffect, TReflectionEffect, TBevelEffect | `effect` | One component holds the list, so effects combine |
| TMonochromeEffect, TSepiaEffect, TInvertEffect, TContrastEffect, THueAdjustEffect… | `effect` | CSS filters |
| TFloatAnimation, TColorAnimation, TPathAnimation | `animation` (`kind`: float, color, path) | Calls any action with the value. Runs on Program time (pauses and scales with it) |
| Interpolation, AnimationType | `interpolation`, `animationType` | linear, quadratic, cubic, quartic, quintic, sinusoidal, exponential, circular, elastic, back, bounce × in / out / inOut |
| Duration, Delay, Loop, AutoReverse, Inverse, Start, Stop, StopAtCurrent, Pause | the same | `play` is Start, because `start` is a reserved hook |
| TViewport3D | `viewport-3d` | A control the renderer draws in (renderer-three `containerSelector`) |
| TCube, TSphere, TCylinder, TCone, TPlane, TDisk, TCapsule, TTorus | `shape-renderer` (existing) | plane, disk, capsule, and torus added to the renderer interface and both renderers |
| TDummy, TCamera, TLight | `transform`, `camera`, `light` (existing) | |
| TLocationSensor | `location-sensor` | Distance threshold, one-shot `getLocation` |
| TMotionSensor | `motion-sensor` | Acceleration, gravity, rotation rate. `requestPermission` for iOS |
| TOrientationSensor (and the compass) | `orientation-sensor` | alpha / beta / gamma, compass heading |
| TCameraComponent | `device-camera` | Front or back camera shown in the control. `capture` gives a data URL straight into an `image` |
| TMediaPlayer + TMediaPlayerControl | `media-player` | Audio or video. play, pause, stop, seek, volume. OnPlay / OnPause / OnEnded / OnTimeUpdate |

The `ui` interface gained a `media` action (play, pause, seek, volume, camera, stop, capture, state). Media events now carry `time` and `duration`. ui-dom listens to events that do not bubble (play, timeupdate…) in the capture phase.

Left out of stage 4, to come later:
- **Style books** (TStyleBook).
- **TModel3D** (importing model files).
- **Materials beyond color** (TTextureMaterialSource).
- **3D text** (TText3D).
- **TLightSensor and the proximity sensor.** Browsers have no API for them.
- **Gestures** (TGestureManager).
- **TBitmapAnimation.**

## Stage 3 mapping: network

HTTP goes through the **`http` interface**:
- `http-fetch` uses the real network, in pages and in Node.js.
- `http-memory` is an in-process server for tests, demos, and offline pages.

Both pass the same conformance tests. A REST client (or anything else) names "its http component" by key, so moving between the real network and the built-in one is a one-line change. The gallery shows this with a check box.

| Delphi / C++Builder | Vibe Prefab | Platform | Notes |
|---|---|---|---|
| TNetHTTPClient, TNetHTTPRequest, THTTPClient, TIdHTTP | `http-fetch` (`http` interface) | any | Any status is a response. Only "no response" is `{ error }`. Timeouts. From a page, the server must allow CORS |
| (test doubles) | `http-memory` (`http` interface) | any | Routes (fixed answers, echoes, `:param` paths), `onRequest` + `respond` for everything else, and a request log |
| TRESTClient + TRESTRequest + TRESTResponse | `rest-client` | any | baseURL plus resource (`customers/{id}` filled from params), query, JSON bodies, JSON answers |
| THTTPBasicAuthenticator, TOAuth2Authenticator (bearer), API keys | `rest-client.auth` | any | basic, bearer, or apiKey (header or query) |
| TRESTResponseDataSetAdapter | `rest-client.dataset` + `rootElement` | any | A JSON array (for example at `data.items`) replaces the dataset's records |
| WebSocket client (sgcWebSockets, TsgcWebSocketClient; not in the stock palette) | `web-socket` | any | Text messages, autoReconnect, state |
| TIdHTTPServer, WebBroker / TWebModule | `http-server` | node | Routes plus `onRequest` / `respond`. CORS for pages (file:// included) |
| TIdTCPClient | `tcp-client` | node | Line mode (WriteLn / ReadLn) or raw chunks |
| TIdTCPServer | `tcp-server` | node | Connection ids, `sendText` to one connection, `sendAll`, disconnect |
| TIdUDPClient, TIdUDPServer | `udp` | node | One component both sends and receives |
| TIdSMTP + TIdMessage + TIdSSLIOHandlerSocketOpenSSL | `smtp` | node | Plain, STARTTLS, or SSL. AUTH PLAIN or LOGIN. UTF-8 text and HTML (multipart/alternative). Refused recipients are skipped |

The gallery checks stage 3 in two places:
- **The page's Network tab** uses the built-in demo API offline, loads REST into a grid, and has the real-network switch and a WebSocket client.
- **The gallery's Node side** (`examples/component-gallery/node-things.ts`, run with `node examples/component-gallery/dist/net-demo.mjs`) serves the same demo API over real HTTP with CORS, plus TCP and UDP echo servers. The browser smoke test talks to it.

The coverage test counts components from both.

Left out of stage 3, to come later:
- **TIdPOP3 / TIdIMAP4** (receiving mail) and **TIdFTP**.
- **A WebSocket server.** Node has no built-in one.
- **TIdHTTPProxyServer.**
- **SOAP** (THTTPRIO).
- **DataSnap / RAD Server.**

### Left out of stage 1, and why

- **Windows-only plumbing:** TTrayIcon, TJumpList, TTaskbar, OLE / COM (TOleContainer), DDE, TXPManifest, TMediaPlayer (MCI), TAnimate (AVI), TComboBoxEx with system images, shell controls. These have no browser or Node.js equivalent. TMediaPlayer comes back in stage 4 as HTML media.
- **Ribbon and Action Manager visual designers.** They are design-time tools. Menus, toolbars, and the action list cover the runtime behaviour.
- **TWebBrowser / TEdgeBrowser.** An iframe component is a small addition, but it was not needed by any app yet.
- **TChart / TeeChart.** These are third-party and are planned with the data stage.
- **Data-aware controls (TDB\*).** These are covered in stage 2 (below).

## Deviations that come from the rules, not from missing work

- **No return values.** Reading `ListBox1.ItemIndex` is `getSelected` with a reply. Events carry what their handler usually needs.
- **One component per control family.** TButton, TBitBtn, and TSpeedButton are one `button` with properties, not three components (the "one module, one code" rule). The same holds for edit, panel, grid, progress, shape, and button-group.
- **Modal means non-blocking.** `ShowModal` and `MessageDlg` do not block the thread. The modal result arrives as a message (form `onClose`, dialog reply).
