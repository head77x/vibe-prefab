// SPDX-License-Identifier: Apache-2.0
import { synthWav } from "../../languages/typescript/src/interfaces/audio.js";
import { Animation } from "../../languages/typescript/src/components/animation/index.js";
import { Camera } from "../../languages/typescript/src/components/camera/index.js";
import { DeviceCamera } from "../../languages/typescript/src/components/device-camera/index.js";
import { Effect } from "../../languages/typescript/src/components/effect/index.js";
import { Light } from "../../languages/typescript/src/components/light/index.js";
import { LocationSensor } from "../../languages/typescript/src/components/location-sensor/index.js";
import { MediaPlayer } from "../../languages/typescript/src/components/media-player/index.js";
import { MotionSensor } from "../../languages/typescript/src/components/motion-sensor/index.js";
import { OrientationSensor } from "../../languages/typescript/src/components/orientation-sensor/index.js";
import { ShapeRenderer } from "../../languages/typescript/src/components/shape-renderer/index.js";
import { Spin } from "../../languages/typescript/src/components/spin/index.js";
import { Transform } from "../../languages/typescript/src/components/transform/index.js";
import { Viewport3d } from "../../languages/typescript/src/components/viewport-3d/index.js";
import { ActionList } from "../../languages/typescript/src/components/action-list/index.js";
import { Button } from "../../languages/typescript/src/components/button/index.js";
import { ButtonGroup } from "../../languages/typescript/src/components/button-group/index.js";
import { Calendar } from "../../languages/typescript/src/components/calendar/index.js";
import { CheckBox } from "../../languages/typescript/src/components/check-box/index.js";
import { Clipboard } from "../../languages/typescript/src/components/clipboard/index.js";
import { ColorPicker } from "../../languages/typescript/src/components/color-picker/index.js";
import { ComboBox } from "../../languages/typescript/src/components/combo-box/index.js";
import { Control } from "../../languages/typescript/src/components/control/index.js";
import { DataLink } from "../../languages/typescript/src/components/data-link/index.js";
import { Dataset } from "../../languages/typescript/src/components/dataset/index.js";
import { DatePicker } from "../../languages/typescript/src/components/date-picker/index.js";
import { Edit } from "../../languages/typescript/src/components/edit/index.js";
import { FindDialog } from "../../languages/typescript/src/components/find-dialog/index.js";
import { Form } from "../../languages/typescript/src/components/form/index.js";
import { HttpFetch } from "../../languages/typescript/src/components/http-fetch/index.js";
import { HttpMemory } from "../../languages/typescript/src/components/http-memory/index.js";
import { RestClient } from "../../languages/typescript/src/components/rest-client/index.js";
import { WebSocketClient } from "../../languages/typescript/src/components/web-socket/index.js";
import { Grid } from "../../languages/typescript/src/components/grid/index.js";
import { Image } from "../../languages/typescript/src/components/image/index.js";
import { ImageList } from "../../languages/typescript/src/components/image-list/index.js";
import { Label } from "../../languages/typescript/src/components/label/index.js";
import { ListBox } from "../../languages/typescript/src/components/list-box/index.js";
import { Memo } from "../../languages/typescript/src/components/memo/index.js";
import { Menu } from "../../languages/typescript/src/components/menu/index.js";
import { MessageDialog } from "../../languages/typescript/src/components/message-dialog/index.js";
import { PaintBox } from "../../languages/typescript/src/components/paint-box/index.js";
import { Panel } from "../../languages/typescript/src/components/panel/index.js";
import { Progress } from "../../languages/typescript/src/components/progress/index.js";
import { RadioButton } from "../../languages/typescript/src/components/radio-button/index.js";
import { RadioGroup } from "../../languages/typescript/src/components/radio-group/index.js";
import { Shape } from "../../languages/typescript/src/components/shape/index.js";
import { Slider } from "../../languages/typescript/src/components/slider/index.js";
import { Splitter } from "../../languages/typescript/src/components/splitter/index.js";
import { StatusBar } from "../../languages/typescript/src/components/status-bar/index.js";
import { Tabs } from "../../languages/typescript/src/components/tabs/index.js";
import { Timer } from "../../languages/typescript/src/components/timer/index.js";
import { TreeView } from "../../languages/typescript/src/components/tree-view/index.js";
import { DocumentTree } from "../../languages/typescript/src/components/document-tree/index.js";
import { RichTextEditor } from "../../languages/typescript/src/components/rich-text-editor/index.js";
import type { Component, ComponentClass, PropsOf } from "../../languages/typescript/src/framework/component.js";
import { type ComponentSpec, Program, type ProgramOptions, type ThingSpec, use } from "../../languages/typescript/src/framework/program.js";
import type { Handler } from "../../languages/typescript/src/interfaces/ui.js";
import { GalleryDirector } from "./components/gallery-director/index.js";

/**
 * The component gallery: one form, like a Delphi demo project, that uses every stage-1 control and system
 * component and writes each event to a log. The host picks the ui (ui-dom in the browser, ui-memory in tests)
 * and the printer (print in the browser).
 */
export type GalleryHost = {
  ui: ComponentSpec;
  /** Draws the FMX tab's 3D view (renderer-three in the page, drawing in the fmxViewport control; renderer-memory in tests). */
  renderer: ComponentSpec;
  printer?: ComponentSpec;
  program?: ProgramOptions;
};

export const DIRECTOR = { thing: "director", component: "director" } as const;
const ev = (event: string): Handler => ({ ...DIRECTOR, action: "event", payload: { event } });
const to = (action: string): Handler => ({ ...DIRECTOR, action });
const run = (name?: string): Handler => ({ thing: "actions", component: "actions", action: "execute", ...(name ? { payload: { name } } : {}) });
const IMAGES = { thing: "images", component: "images" };

type Layout = PropsOf<Control>;
/** A control Thing: where it goes (a control) and what it is (one widget component). */
function control<C extends Component>(id: string, layout: Layout, key: string, type: ComponentClass<C>, props?: PropsOf<C>): ThingSpec {
  return { id, components: [use("control", Control, layout), use(key, type, props)] };
}
/** A data-aware control Thing: placement, the widget, and a data-link to a dataset (TDBEdit = edit + data-link). */
function dataControl<C extends Component>(id: string, layout: Layout, key: string, type: ComponentClass<C>, props: PropsOf<C>, link: PropsOf<DataLink>): ThingSpec {
  return { id, components: [use("control", Control, layout), use(key, type, props), use("link", DataLink, link)] };
}
const inPage = (parent: string, width: number, height: number, hint = ""): Layout => ({ parent, width, height, ...(hint ? { hint } : {}) });

export const TABS = ["Standard", "Additional", "Win32", "System", "Data", "Network", "FMX"];

const LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="10" fill="#0a64d6"/><circle cx="34" cy="40" r="18" fill="#fff" opacity=".9"/><rect x="60" y="24" width="44" height="32" rx="4" fill="#ffd54f"/></svg>')}`;

export function galleryThings(): ThingSpec[] {
  const std = "pageStandard";
  const add = "pageAdditional";
  const w32 = "pageWin32";
  const sys = "pageSystem";
  const dat = "pageData";
  const net = "pageNetwork";
  const fmx = "pageFMX";
  const CUSTOMERS = { thing: "customers", component: "dataset" };
  const ORDERS = { thing: "orders", component: "dataset" };
  const changed = { component: "link", action: "changed" };
  return [
    // ----- non-visual components (the form's "component tray") -----
    { id: "director", components: [use("director", GalleryDirector)] },
    { id: "images", components: [use("images", ImageList, { images: { new: "📄", open: "📂", copy: "📋", paste: "📥", find: "🔍", print: "🖨️", about: "ℹ️" } })] },
    {
      id: "actions",
      components: [
        use("actions", ActionList, {
          actions: [
            { name: "new", caption: "Add grid row" },
            { name: "copy", caption: "Copy" },
            { name: "paste", caption: "Paste" },
            { name: "find", caption: "Find…" },
            { name: "print", caption: "Print…" },
            { name: "about", caption: "About" },
            { name: "message", caption: "MessageDlg", shortcut: "Ctrl+M", controls: ["btnMessage"] },
            { name: "input", caption: "InputBox" },
            { name: "popup", caption: "Popup menu" },
            { name: "grid", caption: "Grid" },
            { name: "exit", caption: "Exit" },
          ],
          onExecute: to("run"),
        }),
      ],
    },
    { id: "clock", components: [use("timer", Timer, { interval: 1000, onTimer: to("tick") })] },
    { id: "clipboard", components: [use("clipboard", Clipboard)] },
    { id: "dialogs", components: [use("message", MessageDialog, { title: "Component Gallery" })] },
    { id: "finder", components: [use("find", FindDialog, { replace: true, left: 360, top: 120, onFind: ev("OnFind"), onReplace: ev("OnReplace") })] },
    {
      id: "popup",
      components: [use("menu", Menu, { kind: "popup", items: [{ name: "copy", caption: "Copy" }, { name: "paste", caption: "Paste" }, { caption: "-" }, { name: "about", caption: "About" }], onClick: run() })],
    },

    {
      id: "customers",
      components: [
        use("dataset", Dataset, {
          fields: [
            { name: "id", type: "number", label: "ID", readOnly: true },
            { name: "name", type: "string", label: "Name", required: true, size: 40 },
            { name: "country", type: "string", label: "Country", default: "Korea" },
            { name: "credit", type: "number", label: "Credit", min: 0, max: 100000 },
            { name: "vip", type: "boolean", label: "VIP" },
            { name: "since", type: "date", label: "Since" },
          ],
          records: [
            { id: 1, name: "Ada Lovelace", country: "UK", credit: 12000, vip: true, since: "2019-03-14" },
            { id: 2, name: "Linus Torvalds", country: "Finland", credit: 800, vip: false, since: "2021-08-25" },
            { id: 3, name: "Grace Hopper", country: "USA", credit: 30000, vip: true, since: "2018-12-09" },
            { id: 4, name: "Sejong", country: "Korea", credit: 5000, vip: false, since: "2023-10-09" },
          ],
          onAfterPost: ev("OnAfterPost"),
          onAfterDelete: ev("OnAfterDelete"),
          onError: ev("OnPostError"),
        }),
      ],
    },
    {
      id: "orders",
      components: [
        use("dataset", Dataset, {
          fields: [
            { name: "id", type: "number", label: "No", readOnly: true },
            { name: "customerId", type: "number" },
            { name: "item", type: "string", label: "Item", required: true },
            { name: "amount", type: "number", label: "Amount", min: 0 },
          ],
          records: [
            { id: 1, customerId: 1, item: "Analytical Engine", amount: 1840 },
            { id: 2, customerId: 1, item: "Notes", amount: 120 },
            { id: 3, customerId: 2, item: "Kernel", amount: 0 },
            { id: 4, customerId: 3, item: "Compiler", amount: 950 },
            { id: 5, customerId: 3, item: "Debugger", amount: 310 },
            { id: 6, customerId: 4, item: "Hangul", amount: 1443 },
          ],
          master: CUSTOMERS,
          masterFields: "id",
          detailFields: "customerId",
          onAfterScroll: to("orderTotal"),
          onAfterPost: to("orderTotal"),
          onAfterDelete: to("orderTotal"),
          onError: ev("OnPostError"),
        }),
      ],
    },

    { id: "demoApi", components: [use("http", HttpMemory, { routes: DEMO_ROUTES })] },
    { id: "realHttp", components: [use("http", HttpFetch, { timeout: 10000 })] },
    { id: "rest", components: [use("rest", RestClient, { http: { thing: "demoApi", component: "http" }, dataset: { thing: "remoteCustomers", component: "dataset" }, rootElement: "items", onAfterExecute: ev("OnAfterExecute"), onError: ev("OnHTTPError") })] },
    { id: "remoteCustomers", components: [use("dataset", Dataset, { fields: [{ name: "id", type: "number", label: "ID" }, { name: "name", type: "string", label: "Name" }, { name: "city", type: "string", label: "City" }] })] },
    { id: "ws", components: [use("ws", WebSocketClient, { onOpen: to("wsEvent"), onMessage: to("wsEvent"), onClose: to("wsEvent"), onError: to("wsEvent") })] },

    // FMX non-visual components and the 3D scene (drawn in fmxViewport by the host's renderer).
    { id: "gps", components: [use("sensor", LocationSensor, { onLocationChanged: to("located"), onError: to("sensorError") })] },
    { id: "motion", components: [use("sensor", MotionSensor, { interval: 250, onDataChanged: to("motionData"), onError: to("sensorError") })] },
    { id: "compass", components: [use("sensor", OrientationSensor, { interval: 250, onDataChanged: to("orientationData"), onError: to("sensorError") })] },
    { id: "cam3d", components: [use("camera", Camera, { position: [0, 2.2, 7], target: [0, 0, 0], fov: 45, background: "#1c2230" })] },
    { id: "sun", components: [use("light", Light, { kind: "directional", intensity: 2.2, position: [3, 5, 6] })] },
    { id: "sky", components: [use("light", Light, { kind: "ambient", color: "#8fa4d8", intensity: 0.8 })] },
    { id: "cube3d", components: [use("transform", Transform, { x: -2.2 }), use("spin", Spin, { speed: [0.6, 0.9, 0] }), use("shape", ShapeRenderer, { shape: "box", size: [1.2, 1.2, 1.2], color: "#4f8cff" })] },
    { id: "sphere3d", components: [use("transform", Transform, { x: 0, y: 0.2 }), use("shape", ShapeRenderer, { shape: "sphere", size: [1.4, 1.4, 1.4], color: "#ffb347" })] },
    { id: "torus3d", components: [use("transform", Transform, { x: 2.2 }), use("spin", Spin, { speed: [1.1, 0.4, 0] }), use("shape", ShapeRenderer, { shape: "torus", size: [1.6, 1.6, 1.6], color: "#58d68d" })] },
    { id: "floor3d", components: [use("transform", Transform, { y: -1, rx: -Math.PI / 2 }), use("shape", ShapeRenderer, { shape: "plane", size: [9, 5, 1], color: "#39415a" })] },

    // ----- the form and its frame -----
    control("main", { align: "client" }, "form", Form, { caption: "Component Gallery", borderStyle: "none" }),
    control("menu", { parent: "main", align: "top", height: 30 }, "menu", Menu, {
      items: [
        { caption: "File", items: [{ name: "new", caption: "Add grid row", shortcut: "Ctrl+Shift+N" }, { name: "print", caption: "Print…", shortcut: "Ctrl+Shift+P" }, { caption: "-" }, { name: "exit", caption: "Exit" }] },
        { caption: "Edit", items: [{ name: "copy", caption: "Copy edit text", shortcut: "Ctrl+Shift+C" }, { name: "paste", caption: "Paste into memo", shortcut: "Ctrl+Shift+V" }, { caption: "-" }, { name: "find", caption: "Find…", shortcut: "F3" }] },
        { caption: "View", items: [{ name: "grid", caption: "Grid", checked: true }, { caption: "Dialogs", items: [{ name: "message", caption: "MessageDlg" }, { name: "input", caption: "InputBox" }] }] },
        { caption: "Help", items: [{ name: "about", caption: "About", shortcut: "F1" }] },
      ],
      onClick: run(),
    }),
    control("toolbar", { parent: "main", align: "top", height: 36 }, "buttons", ButtonGroup, {
      buttons: [
        { name: "new", caption: "Row", icon: "📄", hint: "Add a grid row" },
        { name: "sep1", kind: "separator" },
        { name: "copy", caption: "Copy", icon: "📋" },
        { name: "paste", caption: "Paste", icon: "📥" },
        { name: "find", caption: "Find", icon: "🔍" },
        { name: "sep2", kind: "separator" },
        { name: "left", caption: "Left", kind: "check", group: "align", down: true },
        { name: "center", caption: "Center", kind: "check", group: "align" },
        { name: "sep3", kind: "separator" },
        { name: "about", caption: "About", icon: "ℹ️" },
      ],
      onClick: { ...DIRECTOR, action: "toolbar" },
    }),
    control("status", { parent: "main", align: "bottom", height: 24 }, "status", StatusBar, {
      panels: [{ text: "Ready" }, { text: "0 event(s)", width: 110 }, { text: "Delphi benchmark · stages 1–4", width: 200 }],
    }),
    control("tree", { parent: "main", align: "left", width: 200 }, "tree", TreeView, {
      items: [
        { text: "Standard", expanded: true, children: ["TLabel", "TEdit / TMaskEdit", "TMemo", "TButton", "TCheckBox", "TRadioButton", "TRadioGroup", "TComboBox", "TListBox"].map((text) => ({ text })) },
        { text: "Additional", children: ["TShape", "TImage", "TPaintBox", "TStringGrid", "TColorBox", "TCardPanel", "TCategoryButtons"].map((text) => ({ text })) },
        { text: "Win32", children: ["TTrackBar", "TProgressBar", "TDateTimePicker", "TMonthCalendar", "TGroupBox"].map((text) => ({ text })) },
        { text: "System", children: ["TTimer", "TActionList", "TImageList", "Dialogs", "Clipboard", "TPrinter"].map((text) => ({ text })) },
        { text: "Data", children: ["TFDMemTable", "TDataSource", "TDBGrid", "TDBNavigator", "TDBEdit", "TDBText", "TDBCheckBox", "TDBComboBox"].map((text) => ({ text })) },
        { text: "Network", children: ["TNetHTTPClient", "TRESTClient", "TRESTResponseDataSetAdapter", "WebSocket client"].map((text) => ({ text })) },
        { text: "FMX", children: ["TLayout / TScaledLayout", "TArc, TPie, TPath, TText", "Effects", "Animations", "TViewport3D", "Sensors", "TCameraComponent", "TMediaPlayer"].map((text) => ({ text })) },
      ],
      onChange: to("pickTree"),
      onExpand: ev("OnExpanded"),
    }),
    control("split1", { parent: "main", align: "left", width: 5 }, "splitter", Splitter, { target: "tree", minSize: 120, onMoved: ev("OnMoved") }),
    control("logPanel", { parent: "main", align: "right", width: 320 }, "panel", Panel, { frame: "single" }),
    control("logTitle", { parent: "logPanel", align: "top", height: 28 }, "label", Label, { caption: "  Event log (newest first)" }),
    control("log", { parent: "logPanel", align: "client" }, "list", ListBox),
    control("split2", { parent: "main", align: "right", width: 5 }, "splitter", Splitter, { target: "logPanel", invert: true, minSize: 160 }),
    control("tabs", { parent: "main", align: "client" }, "tabs", Tabs, { tabs: TABS, onChange: ev("OnChange") }),
    ...TABS.map((tab) => control(`page${tab}`, { parent: "tabs" }, "panel", Panel, { layout: "flow", padding: 16, gap: 14, scroll: true })),

    // ----- Standard -----
    control("nameLabel", inPage(std, 120, 28), "label", Label, { caption: "TLabel:", alignment: "right" }),
    control("edit", inPage(std, 230, 28, "TEdit"), "edit", Edit, { placeholder: "Type here (TEdit)", onChange: ev("OnChange") }),
    control("search", inPage(std, 230, 28, "TSearchBox"), "edit", Edit, { kind: "search", placeholder: "Search, then Enter", onSubmit: ev("OnInvokeSearch") }),
    control("phone", inPage(std, 230, 50), "edit", Edit, { label: "TMaskEdit (000-0000-0000)", mask: "000-0000-0000", onChange: ev("OnChange") }),
    control("number", inPage(std, 150, 50), "edit", Edit, { label: "TNumberBox", kind: "number", min: 0, max: 100, text: "42", onChange: ev("OnChange") }),
    control("password", inPage(std, 180, 50), "edit", Edit, { label: "PasswordChar", kind: "password", text: "secret" }),
    control("memo", inPage(std, 320, 110, "TMemo"), "memo", Memo, { text: "TMemo\nMulti-line text.\nEdit ▸ Paste adds lines here.", onChange: ev("OnChange") }),
    control("btnMessage", inPage(std, 150, 32), "button", Button, { caption: "MessageDlg…", icon: "💬", onClick: run("message") }),
    control("btnInput", inPage(std, 130, 32), "button", Button, { caption: "InputBox…", onClick: run("input") }),
    control("btnBold", inPage(std, 36, 32, "TSpeedButton"), "button", Button, { caption: "B", toggle: true, flat: true, onClick: ev("OnClick") }),
    control("btnOpen", inPage(std, 120, 32, "TBitBtn with TImageList"), "button", Button, { caption: "Open", images: IMAGES, imageName: "open", onClick: ev("OnClick") }),
    control("check", inPage(std, 150, 28), "check", CheckBox, { caption: "TCheckBox", checked: true, onClick: ev("OnClick") }),
    control("switch", inPage(std, 170, 28), "check", CheckBox, { caption: "TToggleSwitch", kind: "switch", onClick: ev("OnClick") }),
    control("radioA", inPage(std, 130, 28), "radio", RadioButton, { caption: "TRadioButton A", group: "ab", checked: true, onClick: ev("OnClick") }),
    control("radioB", inPage(std, 130, 28), "radio", RadioButton, { caption: "TRadioButton B", group: "ab", onClick: ev("OnClick") }),
    control("radioGroup", inPage(std, 330, 62), "group", RadioGroup, { caption: "TRadioGroup", items: ["Small", "Medium", "Large"], itemIndex: 1, columns: 3, onClick: ev("OnClick") }),
    control("combo", inPage(std, 200, 30, "TComboBox (csDropDownList)"), "combo", ComboBox, { items: ["Delphi", "C++Builder", "RAD Studio"], itemIndex: 0, onChange: ev("OnChange") }),
    control("comboEdit", inPage(std, 200, 30, "TComboBox (csDropDown)"), "combo", ComboBox, { style: "dropDown", items: ["Pascal", "C++", "TypeScript"], placeholder: "Type or pick", onChange: ev("OnChange") }),
    control("listBox", inPage(std, 200, 130, "TCheckListBox"), "list", ListBox, { items: ["Form", "Button", "Edit", "Grid", "Timer"], checkboxes: true, checked: [true, true], onClick: ev("OnClick"), onClickCheck: ev("OnClickCheck") }),
    control("listMulti", inPage(std, 200, 130, "TListBox (MultiSelect)"), "list", ListBox, {
      items: ["Ctrl+click", "Shift+click", "Arrow keys", "Double-click"],
      icons: ["🖱️", "⇧", "⌨️", "✌️"],
      multiSelect: true,
      onClick: ev("OnClick"),
      onDblClick: ev("OnDblClick"),
    }),

    // ----- Additional -----
    control("rect", inPage(add, 80, 56, "TShape stRectangle"), "shape", Shape, { fill: "#cfe3ff", stroke: "#0a64d6", strokeWidth: 2, onClick: ev("OnClick") }),
    control("round", inPage(add, 80, 56, "TShape stRoundRect"), "shape", Shape, { shape: "roundRect", fill: "#ffe0b2", stroke: "#e65100", strokeWidth: 2 }),
    control("ellipse", inPage(add, 80, 56, "TShape stEllipse"), "shape", Shape, { shape: "ellipse", fill: "#c8e6c9", stroke: "#2e7d32", strokeWidth: 2 }),
    control("circle", inPage(add, 56, 56, "TShape stCircle"), "shape", Shape, { shape: "circle", fill: "#f8bbd0", stroke: "#ad1457", strokeWidth: 2 }),
    control("bevel", inPage(add, 160, 56, "TBevel"), "shape", Shape, { shape: "frame", stroke: "#9e9e9e", strokeWidth: 1 }),
    control("image", inPage(add, 120, 80, "TImage"), "image", Image, { src: LOGO, alt: "Logo", onClick: ev("OnClick") }),
    control("paint", inPage(add, 240, 130, "TPaintBox — click to draw"), "paint", PaintBox, { color: "#fafafa", onPaint: to("paint"), onMouseDown: to("dot") }),
    control("grid", inPage(add, 460, 170, "TStringGrid — double-click to edit, click a header to sort"), "grid", Grid, {
      columns: ["Product", "Year", "Language"],
      widths: [150, 70, 140],
      rows: [
        ["Delphi", "1995", "Object Pascal"],
        ["C++Builder", "1997", "C++"],
        ["Kylix", "2001", "Object Pascal"],
        ["RAD Studio", "2006", "Pascal + C++"],
      ],
      editable: true,
      sortable: true,
      onSelectCell: ev("OnSelectCell"),
      onSetEditText: ev("OnSetEditText"),
    }),
    control("color", inPage(add, 80, 34, "TColorBox"), "color", ColorPicker, { color: "#0a64d6", onChange: ev("OnChange") }),
    control("cards", inPage(add, 220, 110), "panel", Panel, { layout: "cards", frame: "group", caption: "TCardPanel", padding: 8, onCardChange: ev("OnCardChange") }),
    control("card1", { parent: "cards" }, "label", Label, { caption: "Card 1 of 2", alignment: "center" }),
    control("card2", { parent: "cards" }, "label", Label, { caption: "Card 2 of 2 🎉", alignment: "center" }),
    control("btnNextCard", inPage(add, 110, 32), "button", Button, { caption: "Next card", onClick: to("nextCard") }),
    control("categories", inPage(add, 180, 170, "TCategoryButtons"), "buttons", ButtonGroup, {
      orientation: "vertical",
      buttons: [
        { name: "about", caption: "About", icon: "ℹ️", category: "Help" },
        { name: "message", caption: "Message", icon: "💬", category: "Dialogs" },
        { name: "input", caption: "Input", icon: "⌨️", category: "Dialogs" },
        { name: "find", caption: "Find", icon: "🔍", category: "Dialogs" },
      ],
      onClick: run(),
    }),

    // ----- Win32 -----
    control("slider", inPage(w32, 240, 34, "TTrackBar — drives the progress bar"), "slider", Slider, { max: 10, position: 3, onChange: to("slide") }),
    control("progress", inPage(w32, 240, 18, "TProgressBar"), "progress", Progress, { position: 30 }),
    control("spinner", inPage(w32, 34, 34, "TActivityIndicator"), "progress", Progress, { style: "spinner" }),
    control("marquee", inPage(w32, 160, 18, "TProgressBar pbstMarquee"), "progress", Progress, { style: "marquee" }),
    control("date", inPage(w32, 170, 32, "TDateTimePicker"), "date", DatePicker, { value: "2026-11-29", onChange: ev("OnChange") }),
    control("time", inPage(w32, 130, 32, "TTimePicker"), "date", DatePicker, { kind: "time", value: "09:30", onChange: ev("OnChange") }),
    control("calendar", inPage(w32, 260, 230, "TMonthCalendar"), "calendar", Calendar, { date: "2026-11-29", onChange: ev("OnChange") }),
    // TRichEdit = a document-tree (the text, its undo) + a rich-text-editor (typing, IME, caret, marks) on one Thing.
    {
      id: "richEdit",
      components: [
        use("control", Control, inPage(w32, 320, 110, "TRichEdit")),
        use("document", DocumentTree, {
          root: { id: "root", type: "doc", children: [{ type: "block", props: { style: "paragraph" }, children: [{ type: "run", props: { text: "TRichEdit " } }, { type: "run", props: { text: "bold", bold: true } }] }] },
          listeners: [{ component: "editor" }],
        }),
        use("editor", RichTextEditor, { placeholder: "Type here" }),
      ],
    },
    control("groupBox", inPage(w32, 320, 110), "panel", Panel, { frame: "group", caption: "TGroupBox + TGridPanel", layout: "grid", columns: 2, gap: 6, padding: 10 }),
    ...["Bold", "Italic", "Underline", "Strike"].map((caption) => control(`opt${caption}`, { parent: "groupBox", width: 0, height: 26 }, "check", CheckBox, { caption, onClick: ev("OnClick") })),

    // ----- System -----
    control("timerLabel", inPage(sys, 240, 28), "label", Label, { caption: "TTimer: waiting…" }),
    control("timerProgress", inPage(sys, 240, 16, "Moved by the timer"), "progress", Progress, {}),
    ...(
      [
        ["sysAbout", "About (F1)", "about"],
        ["sysFind", "TFindDialog (F3)", "find"],
        ["sysCopy", "Copy edit text", "copy"],
        ["sysPaste", "Paste into memo", "paste"],
        ["sysPrint", "Print…", "print"],
        ["sysPopup", "TPopupMenu", "popup"],
        ["sysRow", "Add grid row", "new"],
      ] as const
    ).map(([id, caption, name]) => control(id, inPage(sys, 170, 32), "button", Button, { caption, images: IMAGES, imageName: name === "popup" ? "" : name, onClick: run(name) })),
    dataControl("dbNav", inPage(dat, 390, 36, "TDBNavigator"), "buttons", ButtonGroup, { showCaptions: false, onClick: changed }, { dataset: CUSTOMERS, kind: "navigator" }),
    control("dbFilter", inPage(dat, 330, 32, "TDataSet.Filter — Enter applies, empty clears"), "edit", Edit, { kind: "search", placeholder: "Filter: vip or country = 'Korea'", onSubmit: to("filter") }),
    dataControl("dbGrid", inPage(dat, 520, 150, "TDBGrid — double-click a cell to edit"), "grid", Grid, { rowSelect: true, editable: true, onSelectCell: changed, onSetEditText: { component: "link", action: "edited" } }, { dataset: CUSTOMERS, kind: "grid", columns: ["id", "name", "country", "credit", "vip"] }),
    dataControl("dbName", inPage(dat, 240, 50), "edit", Edit, { label: "TDBEdit (Name)", onChange: changed }, { dataset: CUSTOMERS, field: "name" }),
    dataControl("dbCountry", inPage(dat, 170, 30, "TDBComboBox (Country)"), "combo", ComboBox, { style: "dropDown", items: ["Finland", "Korea", "UK", "USA"], onChange: changed }, { dataset: CUSTOMERS, field: "country", kind: "combo" }),
    dataControl("dbCredit", inPage(dat, 140, 50), "edit", Edit, { label: "Credit", kind: "number", onChange: changed }, { dataset: CUSTOMERS, field: "credit" }),
    dataControl("dbVip", inPage(dat, 120, 30, "TDBCheckBox"), "check", CheckBox, { caption: "VIP", onClick: changed }, { dataset: CUSTOMERS, field: "vip", kind: "check" }),
    dataControl("dbSince", inPage(dat, 160, 32, "Since (date field)"), "date", DatePicker, { onChange: changed }, { dataset: CUSTOMERS, field: "since", kind: "date" }),
    dataControl("dbText", inPage(dat, 300, 28, "TDBText"), "label", Label, { caption: "" }, { dataset: CUSTOMERS, field: "name", kind: "label" }),
    dataControl("dbOrders", inPage(dat, 400, 130, "Detail TDBGrid (MasterSource = customers)"), "grid", Grid, { rowSelect: true, editable: true, onSelectCell: changed, onSetEditText: { component: "link", action: "edited" } }, { dataset: ORDERS, kind: "grid", columns: ["id", "item", "amount"] }),
    dataControl("dbOrdersNav", inPage(dat, 390, 36, "Orders navigator"), "buttons", ButtonGroup, { showCaptions: false, onClick: changed }, { dataset: ORDERS, kind: "navigator" }),
    control("ordersTotal", inPage(dat, 300, 28, "TAggregateField: SUM(amount)"), "label", Label, { caption: "Orders total: —" }),

    control("netUrl", inPage(net, 420, 50), "edit", Edit, { label: "URL (the built-in demo API answers https://demo.local/api/…)", text: "https://demo.local/api/customers", onSubmit: to("httpGet") }),
    control("netReal", inPage(net, 260, 30, "Off: http-memory (offline). On: http-fetch (the network)"), "check", CheckBox, { caption: "Use the real network (http-fetch)", onClick: to("netMode") }),
    control("btnHttpGet", inPage(net, 150, 32, "TNetHTTPClient.Get"), "button", Button, { caption: "HTTP GET", icon: "🌐", onClick: to("httpGet") }),
    control("btnRest", inPage(net, 230, 32, "TRESTClient + TRESTResponseDataSetAdapter"), "button", Button, { caption: "REST → dataset → grid", icon: "📥", onClick: to("restLoad") }),
    control("netResponse", inPage(net, 520, 120, "Response"), "memo", Memo, { readOnly: true, wordWrap: true, placeholder: "The response appears here" }),
    dataControl("netGrid", inPage(net, 420, 120, "Records loaded by REST"), "grid", Grid, { rowSelect: true, onSelectCell: changed }, { dataset: { thing: "remoteCustomers", component: "dataset" }, kind: "grid" }),
    control("wsUrl", inPage(net, 320, 50), "edit", Edit, { label: "WebSocket URL", text: "wss://echo.websocket.org", onSubmit: to("wsOpen") }),
    control("btnWsOpen", inPage(net, 110, 32), "button", Button, { caption: "Connect", onClick: to("wsOpen") }),
    control("wsText", inPage(net, 240, 32), "edit", Edit, { placeholder: "Message, then Enter", onSubmit: to("wsSend") }),
    control("wsState", inPage(net, 420, 28), "label", Label, { caption: "WebSocket: closed" }),

    // Layout: FMX aligns, margins, anchors, and a scaled layout.
    control("fmxLayout", inPage(fmx, 300, 170, "TLayout with FMX aligns"), "panel", Panel, { frame: "single" }),
    control("fmxTop", { parent: "fmxLayout", align: "top", height: 26, margins: { left: 6, top: 6, right: 6, bottom: 0 } }, "label", Label, { caption: "Align = Top, Margins = 6", alignment: "center" }),
    control("fmxCenter", { parent: "fmxLayout", align: "center", width: 44, height: 44 }, "shape", Shape, { shape: "circle", fill: "#ff7a59", stroke: "" }),
    control("fmxPinned", { parent: "fmxLayout", align: "none", width: 180, height: 22, anchors: ["right", "bottom"], right: 6, bottom: 4 }, "label", Label, { caption: "Anchors = Right, Bottom", alignment: "right" }),
    control("fmxScaledBox", inPage(fmx, 170, 90, "TScaledLayout: the 80 x 30 design is drawn to fit"), "panel", Panel, { frame: "lowered" }),
    control("fmxScaled", { parent: "fmxScaledBox", align: "scale", width: 80, height: 30 }, "shape", Shape, { shape: "text", text: "Scaled", fontSize: 20, fontWeight: "700", fill: "#0a64d6", stroke: "" }),

    // Shapes with effects.
    { id: "fmxPie", components: [use("control", Control, inPage(fmx, 90, 90, "TPie + TShadowEffect")), use("shape", Shape, { shape: "pie", startAngle: -90, sweepAngle: 250, fill: "#f4b400", stroke: "#a87900" }), use("effect", Effect, { effects: [{ kind: "shadow", distance: 5, softness: 4 }] })] },
    { id: "fmxArc", components: [use("control", Control, inPage(fmx, 90, 90, "TArc")), use("shape", Shape, { shape: "arc", startAngle: 135, sweepAngle: 270, stroke: "#0a64d6", strokeWidth: 8 })] },
    { id: "fmxStar", components: [use("control", Control, inPage(fmx, 90, 90, "TPath + TGlowEffect")), use("shape", Shape, { shape: "path", path: "M50 5 L61 38 L95 38 L67 58 L78 92 L50 71 L22 92 L33 58 L5 38 L39 38 Z", gradient: { from: "#ffe259", to: "#ffa751", angle: 90 }, stroke: "#c77700" }), use("effect", Effect, { effects: [{ kind: "glow", color: "#ffcc00", softness: 8 }] })] },
    { id: "fmxText", components: [use("control", Control, inPage(fmx, 230, 60, "TText + TReflectionEffect")), use("shape", Shape, { shape: "text", text: "FireMonkey", fontSize: 34, fontWeight: "800", gradient: { from: "#7b2ff7", to: "#f107a3" }, stroke: "" }), use("effect", Effect, { effects: [{ kind: "reflection", opacity: 0.35, length: 0.6 }] })] },
    { id: "fmxPhotoFx", components: [use("control", Control, inPage(fmx, 120, 80, "TImage + TMonochromeEffect (click to toggle)")), use("image", Image, { src: LOGO, onClick: { component: "effect", action: "toggle" } }), use("effect", Effect, { effects: [{ kind: "monochrome" }, { kind: "innerGlow", color: "#ffffff", softness: 10 }] })] },

    // Animations.
    { id: "fmxSpinner", components: [use("control", Control, inPage(fmx, 60, 60, "TFloatAnimation on RotationAngle (Loop)")), use("shape", Shape, { shape: "roundRect", radius: 10, gradient: { from: "#00c6ff", to: "#0072ff", angle: 45 }, stroke: "" }), use("spin", Animation, { property: "rotationAngle", from: 0, to: 360, duration: 2.5, loop: true, enabled: true })] },
    { id: "fmxPulse", components: [use("control", Control, inPage(fmx, 60, 60, "TColorAnimation (AutoReverse, Loop)")), use("shape", Shape, { shape: "circle", fill: "#ff4b2b", stroke: "" }), use("pulse", Animation, { target: { component: "shape" }, action: "setProps", kind: "color", property: "fill", from: "#ff4b2b", to: "#ffd200", duration: 1, autoReverse: true, loop: true, interpolation: "sinusoidal", animationType: "inOut", enabled: true })] },
    control("fmxTrack", inPage(fmx, 260, 80, "TPathAnimation (Bounce, Out)"), "panel", Panel, { frame: "lowered" }),
    { id: "fmxRunner", components: [use("control", Control, { parent: "fmxTrack", left: 4, top: 4, width: 22, height: 22 }), use("shape", Shape, { shape: "circle", fill: "#2e7d32", stroke: "" }), use("move", Animation, { kind: "path", action: "setBounds", path: [[4, 4], [230, 4], [230, 52], [4, 52]], duration: 2, interpolation: "bounce", animationType: "out", onFinish: ev("OnFinish") })] },
    control("btnRun", inPage(fmx, 90, 32), "button", Button, { caption: "Run ▶", onClick: { thing: "fmxRunner", component: "move", action: "play" } }),

    // 3D.
    control("fmxViewport", inPage(fmx, 420, 230, "TViewport3D: TCube, TSphere, TTorus, TPlane, TLight, TCamera"), "viewport", Viewport3d, { onMouseDown: ev("OnMouseDown") }),

    // Sensors, camera, media.
    control("btnLocate", inPage(fmx, 150, 32, "TLocationSensor"), "button", Button, { caption: "Where am I?", icon: "📍", onClick: to("locate") }),
    control("fmxSensors", inPage(fmx, 230, 28, "TMotionSensor + TOrientationSensor"), "check", CheckBox, { caption: "Motion and orientation", kind: "switch", onClick: to("sensors") }),
    control("fmxSensorText", inPage(fmx, 420, 46), "label", Label, { caption: "Sensors: off", wordWrap: true, layout: "top" }),
    control("fmxCamera", inPage(fmx, 200, 150, "TCameraComponent"), "camera", DeviceCamera, { image: { thing: "fmxPhoto", component: "image" }, onOpen: ev("OnOpen"), onCapture: ev("OnSampleBufferReady"), onError: ev("OnCameraError") }),
    control("btnCamOpen", inPage(fmx, 110, 32), "button", Button, { caption: "Camera on", icon: "📷", onClick: { thing: "fmxCamera", component: "camera", action: "open" } }),
    control("btnCamShot", inPage(fmx, 100, 32), "button", Button, { caption: "Capture", onClick: { thing: "fmxCamera", component: "camera", action: "capture" } }),
    control("fmxPhoto", inPage(fmx, 120, 90, "The captured photo"), "image", Image, { alt: "Photo" }),
    control("fmxPlayer", inPage(fmx, 300, 54, "TMediaPlayer + TMediaPlayerControl"), "media", MediaPlayer, { kind: "audio", src: synthWav([{ hz: 660, seconds: 0.6 }]), onPlay: ev("OnPlay"), onEnded: ev("OnEnded") }),

    control("sysNote", inPage(sys, 520, 60), "label", Label, {
      caption: "Non-visual components on this form: TTimer, TActionList (Ctrl+M runs MessageDlg), TImageList, TFindDialog, message dialogs, Clipboard, and TPrinter.",
      wordWrap: true,
      layout: "top",
    }),
  ];
}

/** The built-in demo API (http-memory): works offline and from file://. */
export const DEMO_ROUTES = [
  { path: "/api/hello", method: "GET", body: "Hello from the built-in demo API" },
  {
    path: "/api/customers",
    method: "GET",
    body: {
      items: [
        { id: 1, name: "Ada Lovelace", city: "London" },
        { id: 2, name: "Grace Hopper", city: "New York" },
        { id: 3, name: "Sejong", city: "Hanyang" },
      ],
    },
  },
  { path: "/api/echo", echo: true },
];

export function createGalleryProgram(host: GalleryHost): Program {
  const program = new Program(host.program);
  program.addThing({ id: "ui", components: [host.ui] });
  program.addThing({ id: "screen", components: [host.renderer] });
  if (host.printer) program.addThing({ id: "printer", components: [host.printer] });
  for (const thing of galleryThings()) program.addThing(thing);
  return program;
}
