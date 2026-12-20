# TypeScript catalog

The first Vibe Prefab catalog. Every component follows [ARCHITECTURE.md](../../ARCHITECTURE.md).

## Layout

- `src/framework/component.ts` — the `Component` base class: properties, actions, lifecycle hooks, `send` / `broadcast` / `reply` / `replyTo`, and runtime services
- `src/framework/program.ts` — `Program` (Things, prefabs, the message queue, `tick`, `whenIdle`, `end`) and the `use()` helper
- `src/framework/testing.ts` — `createTestProgram()` and the recording `Probe` component for tests
- `src/interfaces/` — `storage`, `renderer`, `input`, `stage`, each with a shared conformance test kit
- `src/components/` — one folder per component (`component.json`, `index.ts`, `index.test.ts`)
- `src/catalog.ts` — every component, for validation and tests (apps import components directly)
- `src/schema.ts` — manifest types, `validateManifest()`, and `checkComponent()` (class vs. manifest)
- `schema/component-manifest.schema.json` — JSON Schema for `component.json`

## Components

| Component | What it does | Platform |
|---|---|---|
| **Scene and motion** | | |
| `transform` | Position and rotation; answers `getPose` | any |
| `velocity` | Moves the transform at a constant velocity | any |
| `spin` | Rotates the transform at a constant speed | any |
| `sine-motion` | Swings one velocity axis back and forth | any |
| `bounds` | Clamps the Thing inside a rectangle, or destroys it when it leaves | any |
| `input-mover` | Sets velocity from the input's move control | any |
| **Collision and damage** | | |
| **Physics** (`physics` interface; Unity benchmark stage A, see [`docs/benchmark-unity.md`](../../docs/benchmark-unity.md)) | | |
| `physics-world` | The physics world: built-in 2D / 3D engine, layer matrix, raycast, overlap, character moves | any |
| `collider` | Circle, box, capsule, polygon, sphere colliders and triggers; broadcasts Unity's collision and trigger messages | any |
| `rigidbody` | Rigidbody / Rigidbody2D: forces, torque, velocity, kinematic, constant force | any |
| `joint` | Fixed, hinge, distance, and spring joints with break force | any |
| `effector` | Area, point, and buoyancy effectors | any |
| `character-controller` | CharacterController: Move, SimpleMove, jump, grounded, steps | any |
| **Animation and effects** (Unity stage B) | | |
| `animator` | Animator: states, 1D blend trees, parameters, transitions, cross-fades, clip events | any |
| `constraint` | Position, rotation, parent, and look-at constraints | any |
| `particle-system` | ParticleSystem: emission, shapes, lifetime curves, gravity, floor, instanced drawing | any |
| `line-renderer` | LineRenderer and TrailRenderer | any |
| `lod-group` | LODGroup: renderers by camera distance | any |
| **World and navigation** (Unity stage D) | | |
| `terrain` | Terrain: heightmap mesh, layers, trees, wind-swayed grass, heightfield collider, SampleHeight, brush | any |
| `tilemap` | Grid + Tilemap: instanced tiles, merged tile colliders, Get/SetTile, WorldToCell | any |
| `wind-zone` | WindZone: directional or spherical, turbulence, pulses | any |
| `nav-mesh` | NavMesh: grid baked from physics, A* paths, areas, sample, raycast | any |
| `nav-agent` | NavMeshAgent: walk to destinations, avoidance, ground following | any |
| `nav-obstacle` | NavMeshObstacle (carving) | any |
| `nav-link` | OffMeshLink / NavMeshLink | any |
| **Audio** (`audio` interface; Unity stage C) | | |
| `audio-webaudio` | The audio output in browsers (Web Audio): filters, groups, stereo pan, zone reverb | browser |
| `audio-memory` | The same mix without sound, for tests | any |
| `audio-source` | AudioSource: clip, 3D rolloff, pitch, loop, filters, mixer group, PlayOneShot | any |
| `audio-listener` | AudioListener: follows its transform or a camera | any |
| `audio-reverb-zone` | AudioReverbZone with presets | any |
| `health` | Hit points, invincibility, `onDamaged` / `onDeath`, listeners | any |
| `destroy-on-hit` | Destroys the Thing when hit by listed layers | any |
| `blink-on-damage` | Blinks the shapes while invincible | any |
| **Spawning and scoring** | | |
| `weapon` | Spawns projectiles from muzzles with a cooldown | any |
| `fire-on-input` | Fires the weapon while fire is held | any |
| `fire-at-target` | Aims the weapon at another Thing on an interval | any |
| `spawner` | Spawns weighted random prefabs, faster over time | any |
| `random` | Seeded, repeatable random numbers | any |
| `spawn-on-death` | Spawns a prefab where the Thing died | any |
| `bounty` | Adds points to a score keeper when the Thing dies | any |
| `score-keeper` | Score and best score; can save the best through storage | any |
| `grow-and-fade` | Grows and fades shapes, then destroys the Thing | any |
| **Rendering** (`renderer` interface and its users) | | |
| `renderer-three` | Draws with three.js (WebGL); the only module that imports three.js | browser |
| `renderer-memory` | Records frames, for tests | any |
| `shape-renderer` | Submits one shape at the transform; with a texture it is a SpriteRenderer (sheets, flips, billboards) | any |
| `camera` | Sets the camera and background | any |
| `light` | Adds and removes a light | any |
| `starfield` | A scrolling star background | any |
| **Input** (`input` interface) | | |
| `input-keyboard` | Keyboard controls | browser |
| `input-scripted` | Replays fixed controls, for tests and demos | any |
| **Storage** (`storage` interface) | | |
| `storage-fs` | One file per key in a folder | node |
| `storage-indexeddb` | IndexedDB; works from `file://`; bytes kept as one Blob per append | browser |
| `storage-opfs` | Origin Private File System: one file per key, appends in place; needs http(s) | browser |
| `storage-memory` | In memory, for tests | any |
| **Assets** | | |
| `offline-shell` | Registers the Service Worker an offline build ships (sw.js) so the page opens without a network over https; update and install prompts | browser |
| `asset-library` | Reads an asset manifest (a separate JSON file) and answers the URL for each `asset:<id>` reference; downloads copies into storage in ranges, resuming, with progress and SHA-256 checks, then answers blob: URLs of the local copies (and the saved manifest when offline) | any |
| **Text and documents** | | |
| `front-matter-codec` | Markdown with front matter, both ways | any |
| `text-search` | Filter by words and a tag, then sort | any |
| `document-tree` | Editable node tree: all-or-nothing operations, undo/redo, change listeners | any |
| `html-page-writer` | Site > section > column > block trees to safe, self-contained HTML and CSS | any |
| **3D space** (`stage` interface) | | |
| `stage-css3d` | Page panels in 3D with CSS transforms: flat, scroll flight, or orbit view | browser |
| **Files** | | |
| `file-download` | Save text as a file from a browser | browser |
| `file-pick` | Read a chosen or dropped file as a data URL or text | browser |

| **UI** (`ui` interface; Delphi / C++Builder benchmark, see [`docs/benchmark-delphi.md`](../../docs/benchmark-delphi.md)) | | |
| `ui-dom` | Draws controls as HTML elements with VCL-style align; default theme after Blueprint (light and dark, `colorScheme` fixes one) | browser |
| `ui-memory` | Records the element tree, for headless tests | any |
| `control` | What every control has (TControl): parent, bounds, align, visible, enabled, hint, style | any |
| `form` | A window: title bar, close with modal result, ShowModal, KeyPreview | any |
| `label` | Text, also a link (TLabel, TStaticText, TLinkLabel) | any |
| `button` | TButton, TBitBtn, TSpeedButton: icon, flat, toggle, default / cancel, modal result | any |
| `edit` | TEdit, TMaskEdit, TLabeledEdit, TNumberBox, TSearchBox | any |
| `memo` | Multi-line text (TMemo) | any |
| `check-box` | TCheckBox and TToggleSwitch | any |
| `radio-button` | TRadioButton | any |
| `radio-group` | TRadioGroup | any |
| `list-box` | TListBox, TCheckListBox, TListView list: multi-select, check boxes, icons | any |
| `combo-box` | TComboBox: drop-down list or editable | any |
| `slider` | TTrackBar, TScrollBar | any |
| `progress` | TProgressBar (normal, marquee) and TActivityIndicator | any |
| `panel` | TPanel, TGroupBox, TScrollBox, TFlowPanel, TGridPanel, TStackPanel, TCardPanel | any |
| `splitter` | TSplitter: drag to resize a neighbour | any |
| `shape` | TShape, TBevel, and FMX shapes as SVG: arc, pie, path, text, gradients | any |
| `image` | TImage | any |
| `paint-box` | TPaintBox: drawing commands and pointer events | any |
| `tabs` | TPageControl, TTabControl, TTabSet | any |
| `tree-view` | TTreeView | any |
| `grid` | TStringGrid, TListView report, TValueListEditor: edit, sort, select | any |
| `status-bar` | TStatusBar | any |
| `button-group` | TToolBar, TButtonGroup, TCategoryButtons | any |
| `menu` | TMainMenu and TPopupMenu, with shortcuts | any |
| `date-picker` | TDateTimePicker, TDatePicker, TTimePicker | any |
| `calendar` | TMonthCalendar, TCalendarView | any |
| `color-picker` | TColorBox, TColorDialog | any |
| **System and dialogs** | | |
| `timer` | TTimer | any |
| `action-list` | TActionList: named commands for buttons, menus, and keys | any |
| `image-list` | TImageList: named pictures | any |
| `message-dialog` | ShowMessage, MessageDlg, InputBox, answered by reply | any |
| `find-dialog` | TFindDialog and TReplaceDialog | any |
| `print` | TPrinter and TPrintDialog through the browser's print dialog | browser |
| `clipboard` | Clipboard text | any |
| **Data** (stage 2 of the benchmark) | | |
| `dataset` | TDataSet / TFDMemTable: fields, cursor, edit and post, Delphi filters, index order, aggregates, master-detail, storage | any |
| `data-link` | TDataSource + TDB* controls: binds a field (or the records, or a navigator) to a control on the same Thing | any |

| **Network** (stage 3; `http` interface) | | |
| `http-fetch` | Real HTTP with fetch (TNetHTTPClient / TIdHTTP) | any |
| `http-memory` | An in-process HTTP server and client: routes, onRequest / respond, request log | any |
| `rest-client` | TRESTClient: resources, params, auth, JSON, dataset adapter | any |
| `web-socket` | WebSocket client with reconnect | any |
| `http-server` | TIdHTTPServer: routes, onRequest / respond, CORS | node |
| `tcp-client` | TIdTCPClient: lines or raw | node |
| `tcp-server` | TIdTCPServer: connections, lines or raw | node |
| `udp` | TIdUDPClient / TIdUDPServer in one | node |
| `smtp` | TIdSMTP: STARTTLS / SSL, AUTH, UTF-8 text and HTML mail | node |

| **FireMonkey** (stage 4) | | |
| `effect` | Shadow, glow, inner glow, blur, reflection, bevel, and color effects | any |
| `animation` | Float, color, and path animations with FMX interpolations, on Program time | any |
| `viewport-3d` | A control a renderer draws a 3D scene in (TViewport3D) | any |
| `location-sensor` | TLocationSensor: geolocation | browser |
| `motion-sensor` | TMotionSensor: acceleration and rotation rate | browser |
| `orientation-sensor` | TOrientationSensor: tilt and compass heading | browser |
| `device-camera` | TCameraComponent: live camera in a control, capture to an image | any |
| `media-player` | TMediaPlayer: audio and video | any |

## Commands

Run these from the repository root:

```bash
npm install
npm test
npm run catalog:validate
```

## A small Program

```ts
import { Transform } from "./src/components/transform/index.js";
import { Velocity } from "./src/components/velocity/index.js";
import { createTestProgram } from "./src/framework/testing.js";
import { use } from "./src/framework/program.js";

const t = createTestProgram([
  { id: "ball", components: [use("transform", Transform), use("velocity", Velocity, { vx: 2 })] },
]);
t.program.tick(0.5); // Velocity sends moveBy({ dx: 1 }) to the Transform
await t.request({ thing: "ball", component: "transform" }, "getPose", { reply: t.replyTo("pose") });
// t.payloads("pose")[0].x === 1
```
