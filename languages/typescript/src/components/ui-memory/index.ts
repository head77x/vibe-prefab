// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import {
  alignLayout,
  type Bounds,
  type Container,
  type DrawCommand,
  type Layout,
  type MediaCommand,
  boxOf,
  breakpointOf,
  hitByBoxes,
  mergeClassNames,
  ROOT,
  type UiEvent,
  type UiNode,
} from "../../interfaces/ui.js";

export type MemoryElement = {
  id: string;
  tag: string;
  parent: string | null;
  children: string[];
  attrs: Record<string, string>;
  style: Record<string, string>;
  text: string;
  nodes: UiNode[];
  value: string;
  checked: boolean;
  layout: Layout;
  container: Container;
  listeners: { event: string; to: ResolvedAddress; action: string; selector?: string }[];
  drawn: DrawCommand[];
  focused: boolean;
  /** Recorded media state (video / audio / camera). */
  media: { playing: boolean; time: number; volume: number; muted: boolean; camera: string | null };
  /** IME state, the same rules as ui-dom: set once a listener asks for preserveComposition. */
  ime?: { active: boolean; start: Caret | null; committed: string | null; held: { nodes?: UiNode[]; caret?: Caret } };
  /** Widget class from mount/attrs `class`. */
  widgetClass: string;
  /** Extra CSS classes from className. */
  className: string;
};

type Caret = { anchorSlot: number; anchorOffset: number; focusSlot: number; focusOffset: number };

const flatten = (nodes: UiNode[]): string => nodes.map((n) => (n.text ?? "") + flatten(n.children ?? [])).join("");

/**
 * A ui that keeps the element tree in memory instead of drawing. Implements the ui interface; for headless
 * tests of controls. Layout is computed with the same alignLayout rules as ui-dom. inspect answers the
 * whole recorded element so tests can check attributes, styles, content nodes, and drawing commands.
 * className on mount or attrs is merged into attrs.class; getViewport uses width and height.
 *
 * @implements ui
 * @tags ui, test
 */
export class UiMemory extends Component {
  /** Size of the top level (the "screen"), in pixels. */
  width = 1024;
  height = 768;

  readonly #elements = new Map<string, MemoryElement>();
  readonly #carets = new Map<string, Caret>();
  readonly #rootListeners: MemoryElement["listeners"] = [];

  mount({ id, tag, attrs, className }: { id: string; tag: string; attrs?: Record<string, string>; className?: string }): void {
    const el = this.#el(id);
    el.tag = tag;
    if (attrs) this.attrs({ id, attrs });
    if (className !== undefined) this.attrs({ id, attrs: {}, className });
    else this.#paintClass(el);
  }

  unmount({ id }: { id: string }): void {
    const el = this.#elements.get(id);
    if (!el) return;
    for (const child of [...el.children]) this.unmount({ id: child });
    if (el.parent) {
      const siblings = this.#elements.get(el.parent)?.children;
      siblings?.splice(siblings.indexOf(id), 1);
    }
    this.#elements.delete(id);
    this.#carets.delete(id);
  }

  setParent({ id, parent }: { id: string; parent: string | null }): void {
    const el = this.#el(id);
    if (el.parent) {
      const siblings = this.#elements.get(el.parent)?.children;
      siblings?.splice(siblings.indexOf(id), 1);
    }
    el.parent = parent || null;
    if (el.parent) this.#el(el.parent).children.push(id);
  }

  attrs({ id, attrs = {}, className }: { id: string; attrs?: Record<string, string | null>; className?: string | null }): void {
    const el = this.#el(id);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") {
        el.widgetClass = v ?? "";
        continue;
      }
      if (v === null) delete el.attrs[k];
      else el.attrs[k] = v;
    }
    if (className !== undefined) el.className = className ?? "";
    this.#paintClass(el);
  }

  style({ id, style }: { id: string; style: Record<string, string | null> }): void {
    const el = this.#el(id);
    for (const [k, v] of Object.entries(style)) {
      if (v === null) delete el.style[k];
      else el.style[k] = v;
    }
  }

  text({ id, text }: { id: string; text: string }): void {
    const el = this.#el(id);
    el.text = text;
    el.nodes = [];
  }

  content({ id, nodes }: { id: string; nodes: UiNode[] }): void {
    const el = this.#el(id);
    if (el.ime?.active) {
      el.ime.held.nodes = structuredClone(nodes);
      return;
    }
    el.nodes = structuredClone(nodes).map(withNodeClass);
    el.text = flatten(el.nodes);
  }

  layout({ id, ...layout }: { id: string } & Partial<Layout>): void {
    const el = this.#el(id);
    el.layout = { ...el.layout, ...Object.fromEntries(Object.entries(layout).filter(([, v]) => v !== undefined)) };
  }

  container({ id, container }: { id: string; container: Container }): void {
    this.#el(id).container = { ...container };
  }

  setValue({ id, value, checked }: { id: string; value?: string; checked?: boolean }): void {
    const el = this.#el(id);
    if (value !== undefined) el.value = value;
    if (checked !== undefined) el.checked = checked;
  }

  focus({ id }: { id: string }): void {
    for (const el of this.#elements.values()) el.focused = false;
    this.#el(id).focused = true;
  }

  draw({ id, commands }: { id: string; commands: DrawCommand[] }): void {
    const el = this.#el(id);
    for (const command of commands) {
      if (command.op === "clear") el.drawn = [];
      el.drawn.push(structuredClone(command));
    }
  }

  /** Records media commands; capture answers a tiny fixed image, camera always succeeds. */
  media({ id, command, time, volume, muted, facing = "user", reply }: { id: string; command: MediaCommand; time?: number; volume?: number; muted?: boolean; facing?: string; reply?: Reply }): void {
    const m = this.#el(id).media;
    if (command === "play") m.playing = true;
    else if (command === "pause") m.playing = false;
    else if (command === "seek") m.time = Math.max(0, time ?? 0);
    else if (command === "volume") {
      if (volume !== undefined) m.volume = Math.max(0, Math.min(1, volume));
      if (muted !== undefined) m.muted = muted;
    } else if (command === "stop") {
      m.playing = false;
      m.camera = null;
    } else if (command === "camera") {
      m.camera = facing;
      m.playing = true;
      this.reply(reply, { ok: true });
    } else if (command === "capture") {
      this.reply(reply, m.camera || m.playing ? { src: "data:image/png;base64,iVBORw0KGgo=", width: 1, height: 1 } : { error: "no picture yet" });
    } else if (command === "state") this.reply(reply, { time: m.time, duration: 0, paused: !m.playing, ended: false });
  }

  /**
   * Place the caret or range by text-slot offsets. Headless tests read it back with getSelection; there is no page selection to move.
   */
  setSelection({ id, anchorSlot, anchorOffset, focusSlot, focusOffset }: { id: string; anchorSlot: number; anchorOffset: number; focusSlot?: number; focusOffset?: number }): void {
    const el = this.#el(id);
    const caret = { anchorSlot, anchorOffset, focusSlot: focusSlot ?? anchorSlot, focusOffset: focusOffset ?? anchorOffset };
    if (el.ime?.active) el.ime.held.caret = caret;
    else this.#carets.set(id, caret);
  }

  /**
   * Answer the text selection last set for the element (zeros when none was set).
   * @replies anchorSlot: number - Slot index of the anchor.
   * @replies anchorOffset: number - Character offset of the anchor.
   * @replies focusSlot: number - Slot index of the focus.
   * @replies focusOffset: number - Character offset of the focus.
   */
  getSelection({ id, reply }: { id: string; reply?: Reply }): void {
    this.reply(reply, this.#carets.get(id) ?? { anchorSlot: 0, anchorOffset: 0, focusSlot: 0, focusOffset: 0 });
  }

  /**
   * Keep a listener. prevent and preventKeys mean nothing without a browser; preserveComposition follows IME
   * compositions dispatched to the element by the same rules as ui-dom.
   */
  listen({ id, event, to, action, selector, preserveComposition }: { id: string; event: string; to: ResolvedAddress; action: string; selector?: string; prevent?: boolean; preventKeys?: string[]; preserveComposition?: boolean }): void {
    const list = id === ROOT ? this.#rootListeners : this.#el(id).listeners;
    list.push(selector ? { event, to, action, selector } : { event, to, action });
    if (preserveComposition && id !== ROOT) {
      const el = this.#el(id);
      el.ime ??= { active: false, start: null, committed: null, held: {} };
    }
  }

  /**
   * Act as if the person did something: send the event to every listener of that type on the element. Use the
   * event a control listens for, with the data its content carries: a button "click"; an edit "input" with
   * value, then "keydown" with key "Enter"; a list-box row "click" with data { index: "2" }, its check box with
   * data { index: "2", check: "" }; a radio-group "change" with data { index: "1" }; a message-dialog button "click"
   * with data { button: "OK" } and its text field "input" with value.
   */
  dispatch({ id, event, value, checked, key, data, ...pointer }: Omit<UiEvent, "id"> & { id: string }): void {
    const list = id === ROOT ? this.#rootListeners : this.#elements.get(id)?.listeners;
    if (!list) return;
    if (id !== ROOT) this.setValue({ id, value, checked });
    const el = this.#elements.get(id);
    const payload: UiEvent = { id, event, value: value ?? el?.value, checked: checked ?? el?.checked, data: data ?? {} };
    if (key !== undefined) payload.key = key;
    for (const [k, v] of Object.entries(pointer)) if (v !== undefined) (payload as Record<string, unknown>)[k] = v;
    if (el?.ime && !this.#composition(id, el.ime, payload)) return;
    for (const l of list) if (l.event === event) this.send(l.to, l.action, payload);
  }

  /** The IME rules of ui-dom for a dispatched event: false when the listeners do not hear it. */
  #composition(id: string, ime: NonNullable<MemoryElement["ime"]>, payload: UiEvent): boolean {
    const where = (d: Record<string, string> | undefined): Caret | null =>
      d?.slot !== undefined && d.offset !== undefined
        ? { anchorSlot: Number(d.slot), anchorOffset: Number(d.offset), focusSlot: Number(d.endSlot ?? d.slot), focusOffset: Number(d.endOffset ?? d.offset) }
        : (this.#carets.get(id) ?? null);
    const asData = (c: Caret) => ({ slot: String(c.anchorSlot), offset: String(c.anchorOffset), endSlot: String(c.focusSlot), endOffset: String(c.focusOffset) });
    if (payload.event === "compositionstart") {
      ime.active = true;
      ime.start = where(payload.data);
      ime.committed = null;
      return true;
    }
    if (payload.event === "compositionupdate") return true;
    if (payload.event === "compositionend") {
      ime.active = false;
      ime.committed = payload.value ?? "";
      if (ime.start) payload.data = { ...payload.data, ...asData(ime.start) };
      const held = ime.held;
      ime.held = {};
      if (held.nodes) this.content({ id, nodes: held.nodes });
      if (held.caret) this.setSelection({ id, ...held.caret });
      return true;
    }
    if (ime.active) return false;
    if (payload.event === "beforeinput") {
      if (/Composition/.test(payload.inputType ?? "")) return false;
      if (ime.committed !== null && payload.inputType === "insertText" && payload.value === ime.committed) {
        ime.committed = null;
        return false;
      }
      ime.committed = null;
    }
    return true;
  }

  get({ id, reply }: { id: string; reply?: Reply }): void {
    const el = this.#elements.get(id);
    if (!el) return this.reply(reply, { exists: false });
    this.reply(reply, {
      exists: true,
      tag: el.tag,
      value: el.value,
      checked: el.checked,
      visible: this.#visible(el),
      bounds: this.#bounds(id),
      text: el.text,
      preferred: this.#preferred(id),
      parent: el.parent,
      box: this.#box(id),
      parentSize: (({ width, height }) => ({ width, height }))(this.#client(el.parent)),
    });
  }

  /**
   * Answer the top-level size and breakpoint.
   * @replies width: number - Top-level width in px.
   * @replies height: number - Top-level height in px.
   * @replies breakpoint: string - sm, md, or lg.
   */
  getViewport({ reply }: { reply?: Reply }): void {
    this.reply(reply, { width: this.width, height: this.height, breakpoint: breakpointOf(this.width) });
  }

  /** The content's natural size, estimated: 7 px per character and 18 px per line of text (and per node), and how far child controls reach. */
  #preferred(id: string): { width: number; height: number } {
    const el = this.#elements.get(id) as MemoryElement;
    const textOf = (n: UiNode): string => (n.text ?? "") + (n.children ?? []).map(textOf).join("");
    const lines = [...(el.text ? el.text.split("\n") : []), ...el.nodes.map(textOf)].filter((l) => l.length > 0);
    let width = lines.length > 0 ? Math.max(...lines.map((l) => l.length)) * 7 + 8 : 0;
    let height = lines.length * 18 + (lines.length > 0 ? 8 : 0);
    for (const child of el.children) {
      const c = this.#elements.get(child);
      if (!c?.layout.visible) continue;
      const b = this.#bounds(child);
      width = Math.max(width, b.left + b.width);
      height = Math.max(height, b.top + b.height);
    }
    return { width, height };
  }

  /** The whole recorded element (tests). */
  /**
   * The elements under a point, by their boxes (see the ui interface).
   * @replies ids: string[] - Element ids, topmost first.
   */
  hitTest({ x, y, reply }: { x: number; y: number; reply?: Reply }): void {
    const ids = hitByBoxes([...this.#elements.keys()], x, y, (i) => this.#elements.get(i)?.parent ?? null, (i) => this.#box(i), (i) => this.#elements.get(i)?.layout.visible !== false);
    this.reply(reply, { ids });
  }

  #box(id: string): Bounds {
    return boxOf(id, (i) => this.#elements.get(i)?.parent ?? null, (i) => this.#bounds(i));
  }

  /**
   * Answer everything recorded for one element, for tests to check what a control shows.
   * @replies element: MemoryElement | null - { id, tag, parent, children, attrs, style, text, nodes, value, checked, layout, container, listeners, drawn, focused, media }; text is the element's own text (or its content nodes' text), nodes the content tree ({ tag, attrs?, text?, children? }), null for an unknown id.
   */
  inspect({ id, reply }: { id: string; reply?: Reply }): void {
    const el = this.#elements.get(id);
    this.reply(reply, el ? { element: structuredClone({ ...el, listeners: el.listeners.map((l) => ({ ...l })) }) } : { element: null });
  }

  #el(id: string): MemoryElement {
    let el = this.#elements.get(id);
    if (!el) {
      el = {
        id,
        tag: "div",
        parent: null,
        children: [],
        attrs: {},
        style: {},
        text: "",
        nodes: [],
        value: "",
        checked: false,
        layout: { align: "none", left: 0, top: 0, width: 0, height: 0, visible: true },
        container: { mode: "absolute" },
        listeners: [],
        drawn: [],
        focused: false,
        media: { playing: false, time: 0, volume: 1, muted: false, camera: null },
        widgetClass: "",
        className: "",
      };
      this.#elements.set(id, el);
    }
    return el;
  }

  #visible(el: MemoryElement): boolean {
    if (!el.layout.visible) return false;
    const parent = el.parent ? this.#elements.get(el.parent) : undefined;
    if (!parent) return true;
    if (parent.container.mode === "cards" && parent.children.filter((c) => this.#elements.get(c)?.layout.visible).indexOf(el.id) !== (parent.container.active ?? 0)) return false;
    return this.#visible(parent);
  }

  #client(id: string | null): { width: number; height: number; padding: Required<NonNullable<Container["padding"]>> } {
    const el = id ? this.#elements.get(id) : undefined;
    const size = el ? this.#bounds(el.id) : { width: this.width, height: this.height };
    const p = { top: 0, right: 0, bottom: 0, left: 0, ...el?.container.padding };
    return { width: Math.max(0, size.width - p.left - p.right), height: Math.max(0, size.height - p.top - p.bottom), padding: p };
  }

  #bounds(id: string): Bounds {
    const el = this.#elements.get(id) as MemoryElement;
    const parent = el.parent ? this.#elements.get(el.parent) : undefined;
    const mode = parent?.container.mode ?? "absolute";
    const own = { left: el.layout.left, top: el.layout.top, width: el.layout.width, height: el.layout.height };
    if (mode !== "absolute" && mode !== "cards") return own;
    const client = this.#client(el.parent);
    const siblings = (parent ? parent.children : [...this.#elements.values()].filter((e) => e.parent === null).map((e) => e.id))
      .map((sid) => this.#elements.get(sid) as MemoryElement)
      .map((s) => ({ id: s.id, ...s.layout, ...(mode === "cards" ? { align: "client" as const } : {}) }));
    const placed = alignLayout(client, siblings)[id] ?? own;
    return { ...placed, left: placed.left + client.padding.left, top: placed.top + client.padding.top };
  }

  #paintClass(el: MemoryElement): void {
    const merged = mergeClassNames(el.widgetClass, el.className);
    if (merged) el.attrs.class = merged;
    else delete el.attrs.class;
  }
}

function withNodeClass(node: UiNode): UiNode {
  const className = mergeClassNames(node.attrs?.class, node.className);
  const attrs = { ...(node.attrs ?? {}) };
  if (className) attrs.class = className;
  else delete attrs.class;
  return {
    ...node,
    ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
    ...(node.children ? { children: node.children.map(withNodeClass) } : {}),
  };
}

export default UiMemory;
