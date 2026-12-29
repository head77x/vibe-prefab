// SPDX-License-Identifier: Apache-2.0
import type { Address, Payload, Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * ui: draws controls (buttons, edits, panels, grids…) and reports what the person does with them.
 *
 * Every control is a Thing; its element in the ui has the Thing's id. Positions follow Delphi's VCL:
 * a control has left / top / width / height, or an align ("top", "bottom", "left", "right", "client")
 * that docks it inside its parent in that order (see alignLayout). A parent can instead arrange its
 * children as a flow, a grid, a stack, or cards (one visible at a time).
 *
 * Implementations: ui-dom (real HTML elements) and ui-memory (a recorded tree, for headless tests).
 * The id "@root" means the whole page (for example, to listen for keyboard shortcuts).
 */

/** A small element tree drawn inside a control (list items, tab headers, grid cells…). */
export type UiNode = { tag: string; attrs?: Record<string, string>; className?: string; text?: string; children?: UiNode[] };

/** Visual intent for a button (and similar display nodes). */
export type UiVariant = "default" | "primary" | "secondary" | "ghost" | "danger";

/** Viewport width bands: sm < 768, md < 1024, otherwise lg. */
export type Breakpoint = "sm" | "md" | "lg";

/** Join class tokens, dropping empties and duplicates, in first-seen order. */
export function mergeClassNames(...parts: (string | undefined | null)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    for (const token of part.split(/\s+/)) {
      if (token && !seen.has(token)) {
        seen.add(token);
        out.push(token);
      }
    }
  }
  return out.join(" ");
}

/** Width band for a viewport or ui top level, in CSS pixels. */
export function breakpointOf(width: number): Breakpoint {
  if (width < 768) return "sm";
  if (width < 1024) return "md";
  return "lg";
}

/**
 * VCL aligns (none, top, bottom, left, right, client) plus FireMonkey's: "center" keeps its own size in the
 * middle of the space left, "fit" keeps its proportions and fills that space as far as they allow,
 * "scale" draws its own design size scaled to fit (TScaledLayout), "contents" covers the whole parent.
 */
export type Align = "none" | "top" | "bottom" | "left" | "right" | "client" | "center" | "fit" | "scale" | "contents";
/** Where a control is. scale is set for align "scale": the design size is drawn this many times larger. */
export type Bounds = { left: number; top: number; width: number; height: number; scale?: number };
/** Space kept around an aligned control (FMX Margins). */
export type Margins = { left?: number; top?: number; right?: number; bottom?: number };
/** Edges a control with align "none" keeps its distance to (Anchors). */
export type Anchor = "left" | "top" | "right" | "bottom";
export type Layout = Bounds & {
  align: Align;
  visible: boolean;
  margins?: Margins;
  /** Default left and top. With right (and not left), the control keeps `right` px from the right edge; with both, it stretches. Same for top / bottom. */
  anchors?: Anchor[];
  right?: number;
  bottom?: number;
};
export type ContainerMode = "absolute" | "flow" | "grid" | "stack" | "cards";
export type Container = {
  mode: ContainerMode;
  /** Space kept free inside the edges, in pixels. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number };
  /** Gap between children (flow, grid, stack). */
  gap?: number;
  /** Columns (grid). */
  columns?: number;
  /** Direction (stack). */
  direction?: "vertical" | "horizontal";
  /** Index of the one visible child (cards). */
  active?: number;
};

/** What the person did. Sent to the listener's action. */
export type UiEvent = {
  id: string;
  event: string;
  /** Value of the form field involved (input, select, textarea), if any. */
  value?: string;
  checked?: boolean;
  key?: string;
  /** Key events: typed in a text field (input, textarea, select, or editable content), where keys belong to the field. */
  editable?: boolean;
  /**
   * data-* attributes of the element matched by the listen selector (or of the target). With a selector, the
   * data-* of the elements between the target and the matched one are added too, without overriding the matched
   * one's: a click on <li data-index="2"><input data-check></li> with selector "li" has { index: "2", check: "" }.
   */
  data?: Record<string, string>;
  x?: number;
  y?: number;
  button?: number;
  /** Wheel events: how far it scrolled, in px (positive: down / away). */
  deltaY?: number;
  /** beforeinput and input: insertText, deleteContentBackward, insertParagraph, insertCompositionText, historyUndo, … */
  inputType?: string;
  shift?: boolean;
  ctrl?: boolean;
  alt?: boolean;
  /** Media elements: the playing position and length, in seconds. */
  time?: number;
  duration?: number;
};

/** A media command (video, audio, camera): see the ui interface's media action. */
export type MediaCommand = "play" | "pause" | "seek" | "volume" | "camera" | "stop" | "capture" | "state";

/** One canvas drawing command (paint boxes). Colors are CSS colors. */
export type DrawCommand =
  | { op: "clear"; color?: string }
  | { op: "fillRect" | "strokeRect"; x: number; y: number; width: number; height: number; color: string; lineWidth?: number }
  | { op: "line"; x1: number; y1: number; x2: number; y2: number; color: string; lineWidth?: number }
  | { op: "circle" | "fillCircle"; x: number; y: number; radius: number; color: string; lineWidth?: number }
  | { op: "text"; x: number; y: number; text: string; color: string; font?: string };

/**
 * A Delphi-style event handler property (OnClick, OnChange…): who handles the event, which of its actions
 * runs (defaults to the event name, such as "onClick"), and extra payload fields to add.
 */
export type Handler = Address & { action?: string; payload?: Payload };

export const ROOT = "@root";

/** Send an event to a Delphi-style handler property, if one is set. */
export function fire(
  send: (to: Address, action: string, payload: Payload) => void,
  handler: Handler | null | undefined,
  event: string,
  payload: Payload,
): void {
  if (!handler) return;
  send({ thing: handler.thing, component: handler.component }, handler.action ?? event, { ...handler.payload, ...payload });
}

/**
 * Lay out aligned children inside a parent's client area, like the VCL and FireMonkey: every "top" child
 * is stacked from the top (in order), then every "bottom" child from the bottom, then "left", then
 * "right"; "client" children fill what is left, and "center", "fit", and "scale" children are placed in
 * it. "contents" children cover the whole client area. Margins are kept around aligned children.
 * "none" children keep their own bounds, following their anchors. Invisible children take no space.
 */
export function alignLayout(client: { width: number; height: number }, children: ({ id: string } & Layout)[]): Record<string, Bounds> {
  const out: Record<string, Bounds> = {};
  let top = 0;
  let bottom = client.height;
  let left = 0;
  let right = client.width;
  const m = (c: Layout) => ({ left: 0, top: 0, right: 0, bottom: 0, ...c.margins });
  /** The outer box minus the margins. */
  const inset = (c: Layout, b: Bounds): Bounds => {
    const g = m(c);
    return { left: b.left + g.left, top: b.top + g.top, width: Math.max(0, b.width - g.left - g.right), height: Math.max(0, b.height - g.top - g.bottom) };
  };
  const shown = children.filter((c) => c.visible);
  for (const c of shown.filter((c) => c.align === "top")) {
    const h = c.height + m(c).top + m(c).bottom;
    out[c.id] = inset(c, { left, top, width: Math.max(0, right - left), height: h });
    top += h;
  }
  for (const c of shown.filter((c) => c.align === "bottom")) {
    const h = c.height + m(c).top + m(c).bottom;
    bottom -= h;
    out[c.id] = inset(c, { left, top: bottom, width: Math.max(0, right - left), height: h });
  }
  for (const c of shown.filter((c) => c.align === "left")) {
    const w = c.width + m(c).left + m(c).right;
    out[c.id] = inset(c, { left, top, width: w, height: Math.max(0, bottom - top) });
    left += w;
  }
  for (const c of shown.filter((c) => c.align === "right")) {
    const w = c.width + m(c).left + m(c).right;
    right -= w;
    out[c.id] = inset(c, { left: right, top, width: w, height: Math.max(0, bottom - top) });
  }
  const rest = { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  for (const c of shown) {
    if (c.align === "client") out[c.id] = inset(c, rest);
    else if (c.align === "contents") out[c.id] = inset(c, { left: 0, top: 0, width: client.width, height: client.height });
    else if (c.align === "center" || c.align === "fit" || c.align === "scale") {
      const area = inset(c, rest);
      const k = c.width > 0 && c.height > 0 ? Math.min(area.width / c.width, area.height / c.height) : 1;
      const [w, h] = c.align === "center" ? [Math.min(c.width, area.width), Math.min(c.height, area.height)] : [c.width * k, c.height * k];
      const placed = { left: area.left + (area.width - w) / 2, top: area.top + (area.height - h) / 2 };
      out[c.id] = c.align === "scale" ? { ...placed, width: c.width, height: c.height, scale: k } : { ...placed, width: w, height: h };
    } else if (c.align === "none") {
      const anchors = c.anchors ?? ["left", "top"];
      const b = { left: c.left, top: c.top, width: c.width, height: c.height };
      if (anchors.includes("right")) {
        if (anchors.includes("left")) b.width = Math.max(0, client.width - c.left - (c.right ?? 0));
        else b.left = client.width - (c.right ?? 0) - c.width;
      }
      if (anchors.includes("bottom")) {
        if (anchors.includes("top")) b.height = Math.max(0, client.height - c.top - (c.bottom ?? 0));
        else b.top = client.height - (c.bottom ?? 0) - c.height;
      }
      out[c.id] = b;
    }
  }
  return out;
}

/**
 * A small helper every control component uses to talk to the ui: element id = the component's Thing id.
 * Create it with the component's send function and getters for its ui address and Thing id.
 */
/** An element's box relative to the ui's top level, summing its bounds and its ancestors'. */
export function boxOf(id: string, parentOf: (id: string) => string | null, boundsOf: (id: string) => Bounds): Bounds {
  const b = boundsOf(id);
  const box = { left: b.left, top: b.top, width: b.width, height: b.height };
  for (let p = parentOf(id); p !== null; p = parentOf(p)) {
    const pb = boundsOf(p);
    box.left += pb.left;
    box.top += pb.top;
  }
  return box;
}

/**
 * The elements under a point, by their boxes: deeper elements first, and later siblings before earlier ones
 * (they are drawn on top). For uis that cannot ask the page what is under the pointer.
 */
export function hitByBoxes(ids: string[], x: number, y: number, parentOf: (id: string) => string | null, boxOfId: (id: string) => Bounds, visible: (id: string) => boolean): string[] {
  const depth = (id: string) => {
    let d = 0;
    for (let p = parentOf(id); p !== null; p = parentOf(p)) d++;
    return d;
  };
  const shown = (id: string) => {
    for (let p: string | null = id; p !== null; p = parentOf(p)) if (!visible(p)) return false;
    return true;
  };
  return ids
    .map((id, order) => ({ id, order, depth: depth(id) }))
    .filter(({ id }) => {
      if (!shown(id)) return false;
      const b = boxOfId(id);
      return x >= b.left && x < b.left + b.width && y >= b.top && y < b.top + b.height;
    })
    .sort((a, b) => b.depth - a.depth || b.order - a.order)
    .map((h) => h.id);
}

export function uiClient(send: (to: Address, action: string, payload: Payload) => void, ui: () => Address, id: () => string) {
  const call = (action: string, payload: Payload = {}) => send(ui(), action, { id: id(), ...payload });
  return {
    mount: (tag: string, attrs?: Record<string, string>, className?: string) => call("mount", { tag, ...(attrs ? { attrs } : {}), ...(className ? { className } : {}) }),
    attrs: (attrs: Record<string, string | null>, className?: string | null) => call("attrs", className !== undefined ? { attrs, className } : { attrs }),
    style: (style: Record<string, string | null>) => call("style", { style }),
    text: (text: string) => call("text", { text }),
    content: (nodes: UiNode[]) => call("content", { nodes }),
    container: (container: Container) => call("container", { container }),
    setValue: (value: { value?: string; checked?: boolean }) => call("setValue", value),
    listen: (event: string, to: Reply["to"], action: string, options: { selector?: string; prevent?: boolean; preventKeys?: string[]; preserveComposition?: boolean; on?: string } = {}) =>
      send(ui(), "listen", {
        id: options.on ?? id(),
        event,
        to,
        action,
        ...(options.selector ? { selector: options.selector } : {}),
        ...(options.prevent ? { prevent: true } : {}),
        ...(options.preventKeys ? { preventKeys: options.preventKeys } : {}),
        ...(options.preserveComposition ? { preserveComposition: true } : {}),
      }),
    setSelection: (selection: { anchorSlot: number; anchorOffset: number; focusSlot?: number; focusOffset?: number }) => call("setSelection", selection),
    focus: () => call("focus"),
    draw: (commands: DrawCommand[]) => call("draw", { commands }),
    media: (command: MediaCommand, options: { time?: number; volume?: number; muted?: boolean; facing?: "user" | "environment"; reply?: Reply } = {}) => call("media", { command, ...options }),
    get: (reply: Reply) => call("get", { reply }),
    unmount: () => call("unmount"),
  };
}

const id = { type: "string", description: "Element id (the control's Thing id).", required: true };

export const uiInterface: InterfaceDefinition = {
  name: "ui",
  description:
    "Draws controls as elements keyed by Thing id and reports events. VCL-style align layout (alignLayout), flow / grid / stack / cards containers, a small node tree per element, canvas drawing, and events sent to listeners as UiEvent. Unknown ids are created on first use as plain boxes. Optional className on mount, attrs, and content nodes attaches CSS or Tailwind classes; getViewport answers the top-level size and breakpoint (sm < 768, md < 1024, else lg).",
  actions: {
    mount: {
      description: "Create the element (or change its tag, keeping its children, styles, and listeners).",
      payload: { id, tag: { type: "string", description: "HTML-like tag: div, button, input, select, textarea, canvas…", required: true }, attrs: { type: "Record<string,string>", description: "Attributes." }, className: { type: "string", description: "Extra CSS classes (Tailwind utilities or app CSS), kept when the widget later sets its own class." } },
    },
    unmount: { description: "Remove the element and its children.", payload: { id } },
    setParent: { description: "Put the element inside another (null for the top level).", payload: { id, parent: { type: "string | null", description: "Parent id.", required: true } } },
    attrs: { description: "Set attributes; null removes one. className sets extra CSS classes without replacing the widget class.", payload: { id, attrs: { type: "Record<string,string|null>", description: "Attributes.", required: true }, className: { type: "string | null", description: "Extra CSS classes; null clears them." } } },
    style: { description: "Set inline styles; null removes one.", payload: { id, style: { type: "Record<string,string|null>", description: "CSS properties.", required: true } } },
    text: { description: "Replace the element's own content with text.", payload: { id, text: { type: "string", description: "Text.", required: true } } },
    content: { description: "Replace the element's own content with a node tree (child controls stay). Where a node keeps its tag, ui-dom updates the element in place, so a redraw keeps focus, typed text, and double-clicks. A node may set className (merged with attrs.class).", payload: { id, nodes: { type: "UiNode[]", description: "Nodes.", required: true } } },
    layout: {
      description: "Set the element's bounds, align, and visibility (VCL style).",
      payload: { id, align: { type: "Align", description: "none, top, bottom, left, right, client, center, fit, scale, contents." }, margins: { type: "Margins", description: "Space around aligned controls." }, anchors: { type: "Anchor[]", description: "Edges kept for align none." }, right: { type: "number", description: "px from the right edge (anchored right)" }, bottom: { type: "number", description: "px from the bottom edge (anchored bottom)" }, left: { type: "number", description: "px" }, top: { type: "number", description: "px" }, width: { type: "number", description: "px" }, height: { type: "number", description: "px" }, visible: { type: "boolean", description: "Shown." } },
    },
    container: { description: "How the element arranges its child controls.", payload: { id, container: { type: "Container", description: "{ mode, padding, gap, columns, direction, active }", required: true } } },
    setValue: { description: "Set a form field's value or checked state.", payload: { id, value: { type: "string", description: "Value." }, checked: { type: "boolean", description: "Checked." } } },
    focus: { description: "Give the element keyboard focus.", payload: { id } },
    draw: { description: "Run canvas drawing commands (canvas elements).", payload: { id, commands: { type: "DrawCommand[]", description: "Commands.", required: true } } },
    media: {
      description:
        "Control a video or audio element (or the one inside the element): play, pause, seek (time), volume (volume, muted), camera (show the device camera, facing), stop (pause and turn the camera off), capture (answer the current frame as an image), state (answer time, duration, paused, ended).",
      payload: {
        id,
        command: { type: "MediaCommand", description: "play, pause, seek, volume, camera, stop, capture, state.", required: true },
        time: { type: "number", description: "Seconds (seek)." },
        volume: { type: "number", description: "0 to 1 (volume)." },
        muted: { type: "boolean", description: "Muted (volume)." },
        facing: { type: "string", description: '"user" (front) or "environment" (back) camera.' },
        reply: { type: "Reply", description: "Where to send the answer (camera, capture, state)." },
      },
      replies: {
        src: { type: "string", description: "capture: the frame as a data: URL." },
        width: { type: "number", description: "capture: frame width." },
        height: { type: "number", description: "capture: frame height." },
        time: { type: "number", description: "state: position in seconds." },
        duration: { type: "number", description: "state: length in seconds." },
        paused: { type: "boolean", description: "state: paused." },
        ok: { type: "boolean", description: "camera: the camera is showing." },
        error: { type: "string", description: "Set when the command failed (no camera, permission refused…)." },
      },
    },
    listen: {
      description: "Send events of one type on the element (or matching selector inside it) to an action.",
      payload: {
        id,
        event: { type: "string", description: "click, dblclick, input, change, beforeinput, keydown, pointerdown, pointermove, pointerup, focus, blur, contextmenu, compositionstart, compositionupdate, compositionend…", required: true },
        to: { type: "ResolvedAddress", description: "Listener.", required: true },
        action: { type: "string", description: "Listener action.", required: true },
        selector: { type: "string", description: "Only events inside a matching descendant." },
        prevent: { type: "boolean", description: "Call preventDefault." },
        preventKeys: { type: "string[]", description: "Key events: call preventDefault for these shortcuts (\"Ctrl+Z\", \"Delete\"…), except typed in a text field (where only Ctrl / Alt shortcuts that are not text-editing keys are stopped)." },
        preserveComposition: { type: "boolean", description: "For an editable element whose component draws its own text (a rich-text editor): beforeinput typing is prevented so the component owns the text, but an IME composition (Korean, Japanese, Chinese) is left to the browser. While a composition runs in the element its listeners hear only the composition events; compositionend carries the committed text as value and the caret where the composition began as data.slot and data.offset, a duplicate insertText right after it is dropped, and content and setSelection wait until the composition ends." },
      },
    },
    setSelection: {
      description: "Place the caret or range inside an element by text-slot offsets (data-slot on the slot, then a character offset in that slot's text, where an element with data-char, such as a line break or a picture, is one character). A rich-text editor uses this to put the caret back after it redraws.",
      payload: {
        id,
        anchorSlot: { type: "number", description: "Slot index of the anchor.", required: true },
        anchorOffset: { type: "number", description: "Character offset of the anchor in that slot.", required: true },
        focusSlot: { type: "number", description: "Slot index of the focus. Defaults to the anchor." },
        focusOffset: { type: "number", description: "Character offset of the focus. Defaults to the anchor." },
      },
    },
    getSelection: {
      description: "Answer the text selection inside an element, as slot offsets. The page's selection wins when it is inside the element; otherwise the last setSelection is answered.",
      payload: { id, reply: { type: "Reply", description: "Where to send it.", required: true } },
      replies: {
        anchorSlot: { type: "number", description: "Slot index of the anchor." },
        anchorOffset: { type: "number", description: "Character offset of the anchor." },
        focusSlot: { type: "number", description: "Slot index of the focus." },
        focusOffset: { type: "number", description: "Character offset of the focus." },
      },
    },
    hitTest: {
      description: "Answer which elements are under a point (relative to the ui's top level): the topmost first, then the elements it sits in.",
      payload: { x: { type: "number", description: "px from the left of the top level.", required: true }, y: { type: "number", description: "px from the top.", required: true }, reply: { type: "Reply", description: "Where to send it.", required: true } },
      replies: { ids: { type: "string[]", description: "Element ids, topmost first." } },
    },
    dispatch: {
      description: "Act as if the person did something (tests, automation, Delphi's Click method).",
        payload: { id, event: { type: "string", description: "Event type.", required: true }, value: { type: "string", description: "New field value." }, checked: { type: "boolean", description: "New checked state." }, key: { type: "string", description: "Key." }, data: { type: "Record<string,string>", description: "data-* of the matched element." }, x: { type: "number", description: "Pointer x inside the element (or page for @root)." }, y: { type: "number", description: "Pointer y." }, button: { type: "number", description: "Mouse button." }, shift: { type: "boolean", description: "Shift held." }, ctrl: { type: "boolean", description: "Ctrl or Cmd held." }, alt: { type: "boolean", description: "Alt held." }, inputType: { type: "string", description: "beforeinput: insertText, deleteContentBackward, insertParagraph, insertFromPaste, formatBold, historyUndo, … (value is the text typed or pasted)." } },
    },
    get: {
      description: "Answer the element's state.",
      payload: { id, reply: { type: "Reply", description: "Where to send it.", required: true } },
      replies: {
        exists: { type: "boolean", description: "The element exists." },
        tag: { type: "string", description: "Tag." },
        value: { type: "string", description: "Field value." },
        checked: { type: "boolean", description: "Checked." },
        visible: { type: "boolean", description: "Shown." },
        bounds: { type: "Bounds", description: "Laid-out position and size." },
        text: { type: "string", description: "Text content." },
        preferred: { type: "{ width: number; height: number }", description: "The size its content wants: the width of its content on one line, and its height at its current width; child controls count by how far they reach (ContentSizeFitter)." },
        parent: { type: "string | null", description: "Its parent element (null at the top level)." },
        box: { type: "Bounds", description: "Where it is relative to the ui's top level (its root element), for drawing selection frames." },
        parentSize: { type: "{ width: number; height: number }", description: "The room inside its parent (the parent's size less padding; the page at the top level), for AspectRatioFitter." },
      },
    },
    getViewport: {
      description: "Answer the top-level size and breakpoint (sm below 768 px, md below 1024 px, otherwise lg), so an app can collapse a sidebar into a drawer or bottom tabs.",
      payload: { reply: { type: "Reply", description: "Where to send it.", required: true } },
      replies: {
        width: { type: "number", description: "Top-level width in px." },
        height: { type: "number", description: "Top-level height in px." },
        breakpoint: { type: "Breakpoint", description: "sm, md, or lg." },
      },
    },
  },
};

/** Does a key event match a shortcut such as "Ctrl+S", "Ctrl+Shift+N", "F5", "Delete"? */
export function matchesShortcut(shortcut: string, e: { key?: string; ctrl?: boolean; shift?: boolean; alt?: boolean }): boolean {
  if (!shortcut || !e.key) return false;
  const parts = shortcut.split("+").map((p) => p.trim().toLowerCase());
  const key = parts.pop() ?? "";
  const want = { ctrl: parts.includes("ctrl") || parts.includes("cmd"), shift: parts.includes("shift"), alt: parts.includes("alt") };
  const names: Record<string, string> = { del: "delete", esc: "escape", ins: "insert", space: " " };
  return (names[key] ?? key) === e.key.toLowerCase() && want.ctrl === !!e.ctrl && want.shift === !!e.shift && want.alt === !!e.alt;
}

/** Keys a text field uses itself (undo, redo, copy, cut, paste, select all). */
const TEXT_KEYS = new Set(["z", "y", "c", "x", "v", "a"]);

/** May a shortcut run while the person types in a text field? Only Ctrl / Alt shortcuts that are not text-editing keys. */
export function shortcutInField(shortcut: string): boolean {
  const parts = shortcut.split("+").map((p) => p.trim().toLowerCase());
  const key = parts.pop() ?? "";
  return (parts.includes("ctrl") || parts.includes("cmd") || parts.includes("alt")) && !TEXT_KEYS.has(key);
}
