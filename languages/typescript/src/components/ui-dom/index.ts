// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { DEFAULT_THEME } from "../../interfaces/ui-theme.js";
import { alignLayout, type Bounds, boxOf, breakpointOf, hitByBoxes, type Container, type DrawCommand, type Layout, type MediaCommand, mergeClassNames, ROOT, type UiEvent, type UiNode, matchesShortcut, shortcutInField } from "../../interfaces/ui.js";

type Listener = { event: string; to: ResolvedAddress; action: string; selector?: string; prevent?: boolean; preventKeys?: string[]; preserveComposition?: boolean; handler?: (e: Event) => void };
type SlotCaret = { anchorSlot: number; anchorOffset: number; focusSlot: number; focusOffset: number };
type Entry = {
  el: HTMLElement;
  parent: string | null;
  layout: Layout;
  container: Container;
  /** Whether a container was ever set: only then does the layout own the element's padding and flex / grid styles. */
  managed?: boolean;
  /** Nodes this element drew itself (text or content), as opposed to child controls. */
  own: Node[];
  listeners: Listener[];
  /** IME state of an element that draws its own text (a listener asked for preserveComposition). */
  ime?: Composition;
  /** Widget class from mount/attrs `class`, kept apart from className so Tailwind utilities survive a redraw. */
  widgetClass: string;
  /** Extra CSS classes from className (Tailwind or app CSS). */
  className: string;
};

/** An IME composition in an element: while active, its listeners hear only composition events and redraws wait. */
type Composition = { active: boolean; start: SlotCaret | null; committed: string | null; held: { nodes?: UiNode[]; caret?: SlotCaret } };

const FIELD = "input, select, textarea";
/** Content elements that content() always builds anew instead of updating in place (their state is not in attributes). */
const REBUILT = new Set(["canvas", "video", "audio", "iframe"]);
const MEDIA = "video, audio";
const SVG = "http://www.w3.org/2000/svg";
/** Events that do not bubble: listened to in the capture phase, so a control hears them from its inner elements. */
const NO_BUBBLE = new Set(["play", "pause", "playing", "ended", "timeupdate", "loadedmetadata", "durationchange", "volumechange", "seeked", "waiting", "focus", "blur", "load", "error", "scroll"]);

/**
 * A ui made of real HTML elements. Implements the ui interface. Each control is an element whose
 * data-ui-id is its Thing id; aligned children are positioned with the VCL rules (alignLayout) and laid
 * out again when their container is resized. Flow, grid, and stack containers use CSS flexbox and grid.
 * className on mount or attrs adds CSS or Tailwind classes without replacing the widget class. getViewport
 * answers the top-level size and breakpoint (sm below 768 px).
 *
 * @platform browser
 * @implements ui
 * @tags ui, dom, browser
 */
export class UiDom extends Component {
  /** Element the top-level controls go in; null means the rootSelector element, or document.body. */
  root: HTMLElement | null = null;
  /**
   * CSS selector of the element to draw in (looked up at start), for a ui hosted inside another page's element.
   * Then pointer events listened to on the page (@root) are those inside that element, with x and y relative to
   * it; key events still come from the whole page.
   */
  rootSelector = "";
  /** The page; null means globalThis.document. */
  document: Document | null = null;
  /** "default" adds the built-in control stylesheet (modern SaaS, light and dark) to the page at start; "none" adds nothing. */
  theme: "default" | "none" = "default";
  /** "auto" follows the system's light or dark setting; "light" or "dark" fixes the theme's colors for the whole page. */
  colorScheme: "auto" | "light" | "dark" = "auto";

  readonly #entries = new Map<string, Entry>();
  readonly #carets = new Map<string, SlotCaret>();
  readonly #rootListeners: Listener[] = [];
  #pending = new Set<string | null>();
  #scheduled = false;
  #observer: ResizeObserver | undefined;
  #onResize: (() => void) | undefined;

  start(): void {
    const doc = this.#doc();
    if (!this.root && this.rootSelector) this.root = doc.querySelector<HTMLElement>(this.rootSelector);
    if (this.theme === "default" && !doc.getElementById("pc-theme")) {
      const style = doc.createElement("style");
      style.id = "pc-theme";
      style.textContent = DEFAULT_THEME;
      doc.head.append(style);
    }
    if (this.colorScheme !== "auto") doc.documentElement.setAttribute("data-pc-scheme", this.colorScheme);
    const Observer = (doc.defaultView as unknown as { ResizeObserver?: typeof ResizeObserver } | null)?.ResizeObserver;
    if (Observer) {
      this.#observer = new Observer((items) => {
        for (const item of items) {
          const id = (item.target as HTMLElement).dataset?.uiId;
          this.#relayout(id ?? null);
        }
      });
      this.#observer.observe(this.#rootEl());
    }
    this.#syncViewport();
    const win = doc.defaultView;
    if (win) {
      this.#onResize = () => this.#syncViewport();
      win.addEventListener("resize", this.#onResize);
    }
  }

  destroy(): void {
    this.#observer?.disconnect();
    if (this.#onResize) this.#doc().defaultView?.removeEventListener("resize", this.#onResize);
    for (const l of this.#rootListeners) {
      if (!l.handler) continue;
      this.#doc().removeEventListener(l.event, l.handler);
      this.root?.removeEventListener(l.event, l.handler);
    }
    // A hosted ui takes its elements with it (a page's own ui leaves the page as it is).
    if (this.rootSelector) for (const [, entry] of this.#entries) if (entry.parent === null) entry.el.remove();
  }

  mount({ id, tag, attrs, className }: { id: string; tag: string; attrs?: Record<string, string>; className?: string }): void {
    const entry = this.#entry(id);
    if (entry.el.tagName.toLowerCase() !== tag.toLowerCase()) {
      const next = this.#doc().createElement(tag);
      for (const name of entry.el.getAttributeNames()) next.setAttribute(name, entry.el.getAttribute(name) as string);
      while (entry.el.firstChild) next.append(entry.el.firstChild);
      entry.el.replaceWith(next);
      this.#observer?.unobserve(entry.el);
      entry.el = next;
      this.#observer?.observe(next);
      for (const l of entry.listeners) this.#bind(id, l);
    }
    if (attrs || className !== undefined) this.attrs({ id, attrs: attrs ?? {}, className });
    else this.#paintClass(entry);
  }

  unmount({ id }: { id: string }): void {
    const entry = this.#entries.get(id);
    if (!entry) return;
    for (const [childId, child] of [...this.#entries]) if (child.parent === id) this.unmount({ id: childId });
    this.#observer?.unobserve(entry.el);
    entry.el.remove();
    this.#entries.delete(id);
    this.#carets.delete(id);
    this.#schedule(entry.parent);
  }

  setParent({ id, parent }: { id: string; parent: string | null }): void {
    const entry = this.#entry(id);
    const old = entry.parent;
    entry.parent = parent || null;
    (entry.parent ? this.#entry(entry.parent).el : this.#rootEl()).append(entry.el);
    this.#schedule(old);
    this.#schedule(entry.parent);
  }

  attrs({ id, attrs = {}, className }: { id: string; attrs?: Record<string, string | null>; className?: string | null }): void {
    const entry = this.#entry(id);
    const el = entry.el;
    for (const [name, value] of Object.entries(attrs)) {
      if (name === "class") {
        entry.widgetClass = value ?? "";
        continue;
      }
      if (value === null) el.removeAttribute(name);
      else el.setAttribute(name, value);
      if (name === "disabled") for (const field of el.querySelectorAll<HTMLInputElement>(FIELD)) field.disabled = value !== null;
    }
    if (className !== undefined) entry.className = className ?? "";
    this.#paintClass(entry);
  }

  style({ id, style }: { id: string; style: Record<string, string | null> }): void {
    const el = this.#entry(id).el;
    for (const [name, value] of Object.entries(style)) {
      if (value === null) el.style.removeProperty(name);
      else el.style.setProperty(name, value);
    }
  }

  text({ id, text }: { id: string; text: string }): void {
    this.#replaceOwn(id, [this.#doc().createTextNode(text)]);
  }

  content({ id, nodes }: { id: string; nodes: UiNode[] }): void {
    const entry = this.#entry(id);
    // Redrawing under an IME would cancel the syllable being composed: draw when the composition ends.
    if (entry.ime?.active) {
      entry.ime.held.nodes = nodes;
      return;
    }
    entry.own = this.#morph(entry.el, entry.own, nodes, false);
  }

  layout({ id, ...layout }: { id: string } & Partial<Layout>): void {
    const entry = this.#entry(id);
    entry.layout = { ...entry.layout, ...Object.fromEntries(Object.entries(layout).filter(([, v]) => v !== undefined)) };
    this.#schedule(entry.parent);
  }

  container({ id, container }: { id: string; container: Container }): void {
    const entry = this.#entry(id);
    entry.container = { ...container };
    entry.managed = true;
    this.#schedule(id);
  }

  setValue({ id, value, checked }: { id: string; value?: string; checked?: boolean }): void {
    const el = this.#entry(id).el;
    const field = (el.matches(FIELD) ? el : el.querySelector(FIELD)) as HTMLInputElement | null;
    if (!field) return;
    if (value !== undefined && field.value !== value) field.value = value;
    if (checked !== undefined) field.checked = checked;
  }

  focus({ id }: { id: string }): void {
    this.#flush(); // an element shown by a waiting layout cannot take focus until it is laid out
    const el = this.#entry(id).el;
    ((el.matches(FIELD) ? el : (el.querySelector(FIELD) ?? el)) as HTMLElement).focus();
  }

  draw({ id, commands }: { id: string; commands: DrawCommand[] }): void {
    const canvas = this.#entry(id).el as HTMLCanvasElement;
    const ctx = canvas.getContext?.("2d");
    if (!ctx) return;
    // Size the drawing surface to the laid-out bounds (known even while the canvas is hidden), one pixel per px.
    this.#flush();
    const size = this.#bounds(id);
    const width = Math.round(canvas.clientWidth || size.width);
    const height = Math.round(canvas.clientHeight || size.height);
    if (width > 0 && height > 0 && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    for (const c of commands) {
      ctx.save();
      switch (c.op) {
        case "clear":
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (c.color) {
            ctx.fillStyle = c.color;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          break;
        case "fillRect":
          ctx.fillStyle = c.color;
          ctx.fillRect(c.x, c.y, c.width, c.height);
          break;
        case "strokeRect":
          ctx.strokeStyle = c.color;
          ctx.lineWidth = c.lineWidth ?? 1;
          ctx.strokeRect(c.x, c.y, c.width, c.height);
          break;
        case "line":
          ctx.strokeStyle = c.color;
          ctx.lineWidth = c.lineWidth ?? 1;
          ctx.beginPath();
          ctx.moveTo(c.x1, c.y1);
          ctx.lineTo(c.x2, c.y2);
          ctx.stroke();
          break;
        case "circle":
        case "fillCircle":
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
          if (c.op === "fillCircle") {
            ctx.fillStyle = c.color;
            ctx.fill();
          } else {
            ctx.strokeStyle = c.color;
            ctx.lineWidth = c.lineWidth ?? 1;
            ctx.stroke();
          }
          break;
        case "text":
          ctx.fillStyle = c.color;
          ctx.font = c.font ?? "14px system-ui, sans-serif";
          ctx.fillText(c.text, c.x, c.y);
          break;
      }
      ctx.restore();
    }
  }

  media({ id, command, time, volume, muted, facing = "user", reply }: { id: string; command: MediaCommand; time?: number; volume?: number; muted?: boolean; facing?: "user" | "environment"; reply?: Reply }): void {
    const host = this.#entry(id).el;
    const el = (host.matches(MEDIA) ? host : host.querySelector(MEDIA)) as HTMLVideoElement | null;
    if (!el) return this.reply(reply, { error: "no video or audio element" });
    const stopCamera = () => {
      const stream = el.srcObject as MediaStream | null;
      for (const track of stream?.getTracks?.() ?? []) track.stop();
      if (stream) el.srcObject = null;
    };
    switch (command) {
      case "play":
        return void el.play?.()?.catch?.((e: Error) => this.reply(reply, { error: e.message }));
      case "pause":
        return el.pause?.();
      case "seek":
        el.currentTime = Math.max(0, time ?? 0);
        return;
      case "volume":
        if (volume !== undefined) el.volume = Math.max(0, Math.min(1, volume));
        if (muted !== undefined) el.muted = muted;
        return;
      case "stop":
        el.pause?.();
        return stopCamera();
      case "state":
        return this.reply(reply, { time: el.currentTime, duration: Number.isFinite(el.duration) ? el.duration : 0, paused: el.paused, ended: el.ended });
      case "camera": {
        const devices = (this.#doc().defaultView?.navigator as Navigator | undefined)?.mediaDevices;
        if (!devices?.getUserMedia) return this.reply(reply, { error: "this page cannot use a camera" });
        stopCamera();
        this.defer(
          devices.getUserMedia({ video: { facingMode: facing }, audio: false }).then(
            (stream) => {
              el.srcObject = stream;
              el.muted = true;
              void el.play?.()?.catch?.(() => undefined);
              this.reply(reply, { ok: true });
            },
            (e: Error) => this.reply(reply, { error: e.message || String(e) }),
          ),
        );
        return;
      }
      case "capture": {
        const width = el.videoWidth || el.clientWidth;
        const height = el.videoHeight || el.clientHeight;
        const canvas = this.#doc().createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext?.("2d");
        if (!ctx || !width || !height) return this.reply(reply, { error: "no picture yet" });
        ctx.drawImage(el, 0, 0, width, height);
        return this.reply(reply, { src: canvas.toDataURL("image/png"), width, height });
      }
    }
  }

  listen({ id, event, to, action, selector, prevent, preventKeys, preserveComposition }: { id: string; event: string; to: ResolvedAddress; action: string; selector?: string; prevent?: boolean; preventKeys?: string[]; preserveComposition?: boolean }): void {
    const listener: Listener = { event, to, action, ...(selector ? { selector } : {}), ...(prevent ? { prevent } : {}), ...(preventKeys?.length ? { preventKeys } : {}), ...(preserveComposition ? { preserveComposition } : {}) };
    if (id === ROOT) {
      this.#rootListeners.push(listener);
      // Hosted in an element: pointer events come from inside it; keys (which go to the focused element) from the page.
      const scope = this.rootSelector && this.root && !/^key/.test(event) ? this.root : null;
      listener.handler = (e) => this.#deliver(ROOT, listener, e, scope ?? this.#doc().documentElement);
      (scope ?? this.#doc()).addEventListener(event, listener.handler);
      return;
    }
    this.#entry(id).listeners.push(listener);
    this.#bind(id, listener);
    if (preserveComposition) this.#trackComposition(id);
  }

  dispatch({ id, event, value, checked, key, data, x, y, button, deltaY, shift, ctrl, alt, inputType }: Omit<UiEvent, "id"> & { id: string }): void {
    const doc = this.#doc();
    const win = doc.defaultView as unknown as { Event: typeof Event; KeyboardEvent: typeof KeyboardEvent; MouseEvent: typeof MouseEvent; CompositionEvent?: typeof CompositionEvent; InputEvent?: typeof InputEvent };
    let target: HTMLElement = id === ROOT ? doc.body : this.#entry(id).el;
    if (data && Object.keys(data).length > 0 && id !== ROOT) {
      const selector = Object.entries(data)
        .map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${String(v).replace(/"/g, '\\"')}"]`)
        .join("");
      const root = target;
      // One element with every data attribute, or else the deepest one that has them with its ancestors (inside the
      // control), such as an <input data-check> in an <li data-index>.
      const carries = (el: Element) => Object.entries(data).every(([k, v]) => {
        for (let n: Element | null = el; n && n !== root.parentElement; n = n.parentElement) if ((n as HTMLElement).dataset?.[k] === String(v)) return true;
        return false;
      });
      target = root.querySelector<HTMLElement>(selector) ?? [...root.querySelectorAll<HTMLElement>("*")].reverse().find(carries) ?? root;
    }
    const field = (target.matches(FIELD) ? target : target.querySelector(FIELD)) as HTMLInputElement | null;
    if (field) {
      if (value !== undefined) field.value = value;
      if (checked !== undefined) field.checked = checked;
    }
    const init = { bubbles: true, cancelable: true, shiftKey: !!shift, ctrlKey: !!ctrl, altKey: !!alt };
    const box = (id === ROOT ? doc.documentElement : target).getBoundingClientRect();
    const mouse = { ...init, clientX: box.left + (x ?? 0), clientY: box.top + (y ?? 0), button: button ?? 0 };
    const wheel = (doc.defaultView as unknown as { WheelEvent?: typeof WheelEvent }).WheelEvent;
    const e =
      key !== undefined
        ? new win.KeyboardEvent(event, { ...init, key })
        : event === "wheel" && wheel
          ? new wheel(event, { ...mouse, deltaY: deltaY ?? 0 })
          : /click|pointer|mouse|contextmenu/.test(event)
            ? new win.MouseEvent(event, mouse)
            : event.startsWith("composition") && win.CompositionEvent
              ? new win.CompositionEvent(event, { ...init, data: value ?? "" })
              : inputType && win.InputEvent
                ? new win.InputEvent(event, { ...init, inputType, data: value ?? null })
                : new win.Event(event, init);
    // Some DOMs ignore data in the event's init; the event still carries the text the person typed.
    if (value !== undefined && (e instanceof (win.CompositionEvent ?? Object) || inputType) && (e as InputEvent).data !== value) Object.defineProperty(e, "data", { value });
    const fieldEvent = field && /input|change/.test(event) && !inputType;
    ((fieldEvent ? field : target) as HTMLElement).dispatchEvent(e);
  }

  /**
   * Place the caret or range by text-slot offsets (data-slot, then a character offset in that slot).
   */
  setSelection({ id, anchorSlot, anchorOffset, focusSlot, focusOffset }: { id: string; anchorSlot: number; anchorOffset: number; focusSlot?: number; focusOffset?: number }): void {
    const caret = { anchorSlot, anchorOffset, focusSlot: focusSlot ?? anchorSlot, focusOffset: focusOffset ?? anchorOffset };
    this.#carets.set(id, caret);
    const entry = this.#entries.get(id);
    if (!entry) return;
    if (entry.ime?.active) {
      entry.ime.held.caret = caret;
      return;
    }
    const start = slotNode(entry.el, caret.anchorSlot, caret.anchorOffset);
    const end = slotNode(entry.el, caret.focusSlot, caret.focusOffset);
    if (!start || !end) return;
    const doc = this.#doc();
    const sel = doc.getSelection?.();
    if (!sel) return;
    try {
      if (typeof sel.setBaseAndExtent === "function") sel.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
      else {
        const range = doc.createRange();
        range.setStart(start.node, start.offset);
        range.setEnd(end.node, end.offset);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch {
      // The stored caret still answers getSelection when the page cannot place the range.
    }
  }

  /**
   * Answer the text selection as slot offsets.
   * @replies anchorSlot: number - Slot index of the anchor.
   * @replies anchorOffset: number - Character offset of the anchor.
   * @replies focusSlot: number - Slot index of the focus.
   * @replies focusOffset: number - Character offset of the focus.
   */
  getSelection({ id, reply }: { id: string; reply?: Reply }): void {
    const entry = this.#entries.get(id);
    const dom = entry ? readSlotSelection(entry.el) : null;
    this.reply(reply, dom ?? this.#carets.get(id) ?? { anchorSlot: 0, anchorOffset: 0, focusSlot: 0, focusOffset: 0 });
  }

  get({ id, reply }: { id: string; reply?: Reply }): void {
    this.#flush();
    const entry = this.#entries.get(id);
    if (!entry) return this.reply(reply, { exists: false });
    const field = (entry.el.matches(FIELD) ? entry.el : entry.el.querySelector(FIELD)) as HTMLInputElement | null;
    this.reply(reply, {
      exists: true,
      tag: entry.el.tagName.toLowerCase(),
      value: field?.value ?? "",
      checked: field?.checked ?? false,
      visible: entry.el.style.display !== "none" && (entry.parent ? this.#isVisible(entry.parent) : true),
      bounds: this.#bounds(id),
      text: entry.el.textContent ?? "",
      preferred: this.#preferred(id),
      parent: entry.parent,
      box: this.#box(id),
      parentSize: this.#clientSize(entry.parent),
    });
  }

  /**
   * Answer the top-level size and breakpoint.
   * @replies width: number - Top-level width in px.
   * @replies height: number - Top-level height in px.
   * @replies breakpoint: string - sm, md, or lg.
   */
  getViewport({ reply }: { reply?: Reply }): void {
    const size = this.#clientSize(null);
    this.reply(reply, { width: size.width, height: size.height, breakpoint: breakpointOf(size.width) });
  }

  /**
   * The elements under a point (see the ui interface): asked of the page, which knows what is drawn on top.
   * @replies ids: string[] - Element ids, topmost first.
   */
  hitTest({ x, y, reply }: { x: number; y: number; reply?: Reply }): void {
    this.#flush();
    const doc = this.#doc() as Document & { elementsFromPoint?: (x: number, y: number) => Element[] };
    const root = this.#rootEl().getBoundingClientRect();
    const under = doc.elementsFromPoint?.(root.left + x, root.top + y) ?? [];
    const mine = new Map([...this.#entries].map(([i, e]) => [e.el as Element, i]));
    const ids: string[] = [];
    for (const el of under) {
      for (let at: Element | null = el; at; at = at.parentElement) {
        const i = mine.get(at);
        if (i !== undefined && !ids.includes(i)) ids.push(i);
      }
    }
    // Pages that cannot answer (tests without layout) fall back to the boxes.
    if (under.length === 0) ids.push(...hitByBoxes([...this.#entries.keys()], x, y, (i) => this.#entries.get(i)?.parent ?? null, (i) => this.#box(i), (i) => this.#entries.get(i)?.el.style.display !== "none"));
    this.reply(reply, { ids });
  }

  /** Where an element is relative to the root: measured on the page, or summed from bounds without layout. */
  #box(id: string): Bounds {
    const el = (this.#entries.get(id) as Entry).el;
    const r = el.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      const root = this.#rootEl().getBoundingClientRect();
      return { left: r.left - root.left, top: r.top - root.top, width: r.width, height: r.height };
    }
    return boxOf(id, (i) => this.#entries.get(i)?.parent ?? null, (i) => this.#bounds(i));
  }

  /** The content's natural size: max-content width, height at the current width, and how far child controls reach. */
  #preferred(id: string): { width: number; height: number } {
    const el = (this.#entries.get(id) as Entry).el;
    const s = el.style;
    const saved = { width: s.width, height: s.height };
    s.width = "max-content";
    let width = el.offsetWidth;
    s.width = saved.width;
    s.height = "auto";
    let height = el.offsetHeight;
    s.height = saved.height;
    for (const [childId, child] of this.#entries) {
      if (child.parent !== id || child.el.style.display === "none") continue;
      const b = this.#bounds(childId);
      width = Math.max(width, b.left + b.width);
      height = Math.max(height, b.top + b.height);
    }
    return { width, height };
  }

  // ----- internals -----

  #doc(): Document {
    return this.document ?? globalThis.document;
  }

  #rootEl(): HTMLElement {
    return this.root ?? this.#doc().body;
  }

  #entry(id: string): Entry {
    let entry = this.#entries.get(id);
    if (!entry) {
      const el = this.#doc().createElement("div");
      el.dataset.uiId = id;
      el.style.boxSizing = "border-box";
      this.#rootEl().append(el);
      entry = {
        el,
        parent: null,
        layout: { align: "none", left: 0, top: 0, width: 0, height: 0, visible: true },
        container: { mode: "absolute" },
        own: [],
        listeners: [],
        widgetClass: "",
        className: "",
      };
      this.#entries.set(id, entry);
      this.#observer?.observe(el);
    }
    entry.el.dataset.uiId = id;
    return entry;
  }

  #isVisible(id: string): boolean {
    const entry = this.#entries.get(id);
    if (!entry) return true;
    return entry.el.style.display !== "none" && (entry.parent ? this.#isVisible(entry.parent) : true);
  }

  #replaceOwn(id: string, nodes: Node[]): void {
    const entry = this.#entry(id);
    for (const node of entry.own) node.parentNode?.removeChild(node);
    entry.own = nodes;
    entry.el.prepend(...nodes);
  }

  /**
   * Make the nodes `olds` (at the start of `parent`) look like `specs`. A node whose tag matches the spec at the same
   * place is kept and updated rather than replaced, so redrawing a control does not swap the element under the
   * pointer: the browser then still sends dblclick for two clicks on a row that was redrawn in between, and focus,
   * scroll position, and typed text stay. Canvas and media elements are always built anew, as before.
   */
  #morph(parent: Node, olds: Node[], specs: UiNode[], svg: boolean): Node[] {
    const result = specs.map((spec, i) => {
      const old = olds[i];
      if (old && this.#reusable(old, spec, svg)) {
        if (spec.tag === "#text") {
          if (old.nodeValue !== (spec.text ?? "")) old.nodeValue = spec.text ?? "";
        } else this.#patch(old as HTMLElement, spec, svg);
        return old;
      }
      return this.#build(spec, svg);
    });
    const kept = new Set(result);
    for (const old of olds) if (!kept.has(old)) old.parentNode?.removeChild(old);
    result.forEach((node, i) => {
      const ref = i === 0 ? parent.firstChild : (result[i - 1] as Node).nextSibling;
      if (node !== ref) parent.insertBefore(node, ref);
    });
    return result;
  }

  #reusable(old: Node, spec: UiNode, svg: boolean): boolean {
    if (spec.tag === "#text") return old.nodeType === 3;
    if (old.nodeType !== 1 || REBUILT.has(spec.tag.toLowerCase())) return false;
    const el = old as Element;
    const inSvg = svg || spec.tag === "svg";
    return el.localName === (inSvg ? spec.tag : spec.tag.toLowerCase()) && (el.namespaceURI === SVG) === inSvg;
  }

  #patch(el: HTMLElement, spec: UiNode, svg: boolean): void {
    const attrs = nodeAttrs(spec);
    for (const name of el.getAttributeNames()) if (!(name in attrs)) el.removeAttribute(name);
    for (const [k, v] of Object.entries(attrs)) if (el.getAttribute(k) !== v) el.setAttribute(k, v);
    const inSvg = svg || spec.tag === "svg";
    const children: UiNode[] = [...(spec.text !== undefined ? [{ tag: "#text", text: spec.text }] : []), ...(spec.children ?? [])];
    this.#morph(el, Array.from(el.childNodes), children, inSvg && spec.tag !== "foreignObject");
    if ("checked" in el) (el as HTMLInputElement).checked = "checked" in attrs;
    if ("value" in attrs && el.matches(FIELD) && (el as HTMLInputElement).value !== attrs.value) (el as HTMLInputElement).value = attrs.value as string;
  }

  #build(node: UiNode, svg = false): Node {
    const doc = this.#doc();
    if (node.tag === "#text") return doc.createTextNode(node.text ?? "");
    const inSvg = svg || node.tag === "svg";
    const el = inSvg ? (doc.createElementNS(SVG, node.tag) as unknown as HTMLElement) : doc.createElement(node.tag);
    const attrs = nodeAttrs(node);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (node.text !== undefined) el.append(doc.createTextNode(node.text));
    for (const child of node.children ?? []) el.append(this.#build(child, inSvg && node.tag !== "foreignObject"));
    // Attributes do not set a field's live state; mirror them so content renders as described.
    if (attrs.checked !== undefined && "checked" in el) (el as HTMLInputElement).checked = true;
    if (attrs.value !== undefined && el.matches(FIELD)) (el as HTMLInputElement).value = attrs.value;
    return el;
  }

  #paintClass(entry: Entry): void {
    const merged = mergeClassNames(entry.widgetClass, entry.className);
    if (merged) entry.el.setAttribute("class", merged);
    else entry.el.removeAttribute("class");
  }

  #syncViewport(): void {
    const size = this.#clientSize(null);
    this.#doc().documentElement.setAttribute("data-vp-breakpoint", breakpointOf(size.width));
  }

  /** Follow IME compositions in an element (once): where they start, what they commit, and redraws held meanwhile. */
  #trackComposition(id: string): void {
    const entry = this.#entry(id);
    if (entry.ime) return;
    const ime: Composition = { active: false, start: null, committed: null, held: {} };
    entry.ime = ime;
    // Capture on the element itself runs before the listeners' own handlers, so their delivery sees the new state.
    entry.el.addEventListener(
      "compositionstart",
      () => {
        ime.active = true;
        ime.start = readSlotSelection(entry.el);
        ime.committed = null;
      },
      true,
    );
    entry.el.addEventListener(
      "compositionend",
      (e) => {
        ime.active = false;
        ime.committed = (e as CompositionEvent).data ?? "";
        const held = ime.held;
        ime.held = {};
        if (held.nodes) this.content({ id, nodes: held.nodes });
        if (held.caret) this.setSelection({ id, ...held.caret });
      },
      true,
    );
  }

  #bind(id: string, listener: Listener): void {
    const el = this.#entry(id).el;
    const capture = NO_BUBBLE.has(listener.event);
    if (listener.handler) el.removeEventListener(listener.event, listener.handler, capture);
    listener.handler = (e) => this.#deliver(id, listener, e, el);
    el.addEventListener(listener.event, listener.handler, capture);
  }

  #deliver(id: string, listener: Listener, e: Event, scope: Element): void {
    const origin = (e.composedPath?.()[0] ?? e.target) as Element | null;
    let matched: Element | null = origin && origin instanceof (scope.ownerDocument.defaultView as unknown as { Element: typeof Element }).Element ? origin : null;
    if (listener.selector) {
      matched = matched?.closest(listener.selector) ?? null;
      if (!matched || !scope.contains(matched)) return;
    }
    const ime = id === ROOT ? undefined : this.#entries.get(id)?.ime;
    if (ime) {
      const composition = e.type.startsWith("composition");
      // During a composition only the composition events are heard; the browser keeps the provisional text.
      if (ime.active && !composition) return;
      if (e.type === "beforeinput") {
        const input = e as InputEvent;
        if (input.isComposing || /Composition/.test(input.inputType ?? "")) return;
        // Some browsers repeat the committed text as insertText right after compositionend: it is already in.
        if (ime.committed !== null && /^insert(Text|FromComposition)$/.test(input.inputType ?? "") && input.data === ime.committed) {
          ime.committed = null;
          if (listener.preserveComposition) e.preventDefault();
          return;
        }
        ime.committed = null;
      }
    }
    if (listener.prevent) e.preventDefault();
    else if (listener.preserveComposition && e.type === "beforeinput") e.preventDefault();
    const target = (matched ?? scope) as HTMLElement;
    const field = (target.matches?.(FIELD) ? target : target.closest?.(FIELD)) as HTMLInputElement | null;
    const k = e as KeyboardEvent & MouseEvent;
    const data = { ...(target.dataset ?? {}) } as Record<string, string>;
    // With a selector, the data-* of the elements between the one clicked and the matched one come too (the matched
    // one's own win): a click on <li data-index="2"><input data-check></li> with selector "li" has { index, check }.
    if (listener.selector) {
      for (let n: Element | null = origin; n && n !== target; n = n.parentElement) {
        for (const { name, value } of Array.from(n.attributes)) {
          if (!name.startsWith("data-")) continue;
          const k = name.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
          if (!(k in data)) data[k] = value;
        }
      }
    }
    const payload: UiEvent = { id, event: e.type, data };
    if (field) {
      payload.value = field.value;
      payload.checked = field.checked;
    }
    if (typeof k.key === "string") {
      payload.key = k.key;
      if ((origin as Element | null)?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) payload.editable = true;
      const keys = { key: k.key, ctrl: k.ctrlKey || k.metaKey, shift: k.shiftKey, alt: k.altKey };
      if (listener.preventKeys?.some((s) => matchesShortcut(s, keys) && (!payload.editable || shortcutInField(s)))) e.preventDefault();
    }
    const media = (target.matches?.(MEDIA) ? target : target.querySelector?.(MEDIA)) as HTMLMediaElement | null;
    if (media) {
      payload.time = media.currentTime;
      payload.duration = Number.isFinite(media.duration) ? media.duration : 0;
    }
    if (typeof k.clientX === "number") {
      const box = scope.getBoundingClientRect();
      payload.x = k.clientX - box.left;
      payload.y = k.clientY - box.top;
      payload.button = k.button;
    }
    if (typeof (e as WheelEvent).deltaY === "number") payload.deltaY = (e as WheelEvent).deltaY;
    if (k.shiftKey) payload.shift = true;
    if (k.ctrlKey || k.metaKey) payload.ctrl = true;
    if (k.altKey) payload.alt = true;
    const input = e as InputEvent;
    if (typeof input.inputType === "string" && input.inputType) payload.inputType = input.inputType;
    if (e.type.startsWith("composition")) payload.value = (e as CompositionEvent).data ?? "";
    else if (!field && typeof input.data === "string") payload.value = input.data;
    // A paste or drop into editable content brings its plain text (beforeinput carries it in dataTransfer).
    else if (!field && input.dataTransfer) payload.value = input.dataTransfer.getData("text/plain");
    const selected = e.type === "compositionend" && ime?.start ? ime.start : readSlotSelection(scope);
    if (selected) payload.data = { ...data, slot: String(selected.anchorSlot), offset: String(selected.anchorOffset), endSlot: String(selected.focusSlot), endOffset: String(selected.focusOffset) };
    this.send(listener.to, listener.action, payload);
  }

  #schedule(id: string | null): void {
    this.#pending.add(id);
    if (this.#scheduled) return;
    this.#scheduled = true;
    queueMicrotask(() => this.#flush());
  }

  /** Run the layouts waiting to happen (parents first, so children see their parent's final size). */
  #flush(): void {
    this.#scheduled = false;
    const ids = [...this.#pending];
    this.#pending = new Set();
    if (ids.includes(null)) this.#relayout(null);
    for (const pid of ids) if (pid !== null) this.#relayout(pid);
  }

  #children(parent: string | null): [string, Entry][] {
    return [...this.#entries].filter(([, e]) => e.parent === parent);
  }

  #clientSize(parent: string | null): { width: number; height: number } {
    if (parent) {
      const entry = this.#entries.get(parent) as Entry;
      const measured = { width: entry.el.clientWidth, height: entry.el.clientHeight };
      const b = this.#bounds(parent);
      return { width: measured.width || b.width, height: measured.height || b.height };
    }
    const root = this.#rootEl();
    const win = this.#doc().defaultView;
    return { width: root.clientWidth || win?.innerWidth || 1024, height: root.clientHeight || win?.innerHeight || 768 };
  }

  #bounds(id: string): Bounds {
    const entry = this.#entries.get(id) as Entry;
    const s = entry.el.style;
    const px = (v: string, fallback: number) => (v.endsWith("px") ? Number.parseFloat(v) : fallback);
    const b: Bounds = { left: px(s.left, entry.layout.left), top: px(s.top, entry.layout.top), width: px(s.width, entry.layout.width), height: px(s.height, entry.layout.height) };
    const scale = /^scale\(([\d.e+-]+)\)$/.exec(s.transform)?.[1];
    if (scale !== undefined) b.scale = Number(scale);
    return b;
  }

  /** Position the children of one parent (null = top level), then their children. */
  #relayout(parent: string | null): void {
    if (parent !== null && !this.#entries.has(parent)) return; // removed while a layout was waiting
    const container: Container = parent ? ((this.#entries.get(parent) as Entry | undefined)?.container ?? { mode: "absolute" }) : { mode: "absolute" };
    const children = this.#children(parent);
    if (parent && (this.#entries.get(parent) as Entry).managed) {
      const el = (this.#entries.get(parent) as Entry).el;
      const p = { top: 0, right: 0, bottom: 0, left: 0, ...container.padding };
      el.style.padding = container.mode === "absolute" || container.mode === "cards" ? "" : `${p.top}px ${p.right}px ${p.bottom}px ${p.left}px`;
      el.style.display = el.style.display === "none" ? "none" : container.mode === "grid" ? "grid" : container.mode === "flow" || container.mode === "stack" ? "flex" : el.style.display;
      el.style.flexWrap = container.mode === "flow" ? "wrap" : "";
      el.style.alignContent = container.mode === "flow" || container.mode === "grid" ? "flex-start" : "";
      el.style.alignItems = container.mode === "flow" ? "flex-start" : "";
      el.style.flexDirection = container.mode === "stack" && container.direction !== "horizontal" ? "column" : "";
      el.style.gap = container.gap !== undefined && (container.mode === "flow" || container.mode === "grid" || container.mode === "stack") ? `${container.gap}px` : "";
      el.style.gridTemplateColumns = container.mode === "grid" ? `repeat(${Math.max(1, container.columns ?? 2)}, minmax(0, 1fr))` : "";
      if (container.mode === "flow" || container.mode === "grid" || container.mode === "stack") {
        el.style.maxWidth = "100%";
        el.style.minWidth = "0";
      }
    }
    if (parent) {
      const el = (this.#entries.get(parent) as Entry).el;
      if (!el.style.position) el.style.position = "relative";
    }
    if (container.mode === "absolute" || container.mode === "cards") {
      const size = this.#clientSize(parent);
      const p = { top: 0, right: 0, bottom: 0, left: 0, ...container.padding };
      const client = { width: Math.max(0, size.width - p.left - p.right), height: Math.max(0, size.height - p.top - p.bottom) };
      const shown = children.filter(([, e]) => e.layout.visible);
      const active = shown[container.active ?? 0]?.[0];
      const placed = alignLayout(
        client,
        children.map(([cid, e]) => ({ id: cid, ...e.layout, ...(container.mode === "cards" ? { align: "client" as const, visible: e.layout.visible && cid === active } : {}) })),
      );
      for (const [cid, e] of children) {
        const b = placed[cid];
        const s = e.el.style;
        if (!b) {
          s.display = "none";
          continue;
        }
        s.display = "";
        s.position = "absolute";
        s.left = `${b.left + p.left}px`;
        s.top = `${b.top + p.top}px`;
        s.width = `${b.width}px`;
        s.height = `${b.height}px`;
        // TScaledLayout: the design size, drawn larger or smaller.
        if (b.scale !== undefined) {
          s.transform = `scale(${b.scale})`;
          s.transformOrigin = "0 0";
        } else if (e.layout.align === "scale" || s.transformOrigin === "0px 0px") {
          s.transform = "";
          s.transformOrigin = "";
        }
      }
    } else {
      for (const [, e] of children) {
        const s = e.el.style;
        s.position = "relative";
        s.left = s.top = "";
        s.display = e.layout.visible ? "" : "none";
        s.width = e.layout.width > 0 ? `${e.layout.width}px` : "";
        s.height = e.layout.height > 0 ? `${e.layout.height}px` : "";
        s.flex = "0 0 auto";
      }
    }
    for (const [cid] of children) if (this.#children(cid).length > 0) this.#relayout(cid);
  }
}

/** Character offset of a DOM point inside a slot element. */
/** An element marked data-char (a line break, a picture) is one character of a slot's text. */
const isAtom = (node: Node) => node.nodeType === 1 && (node as Element).hasAttribute("data-char");
const lengthOf = (node: Node): number => (isAtom(node) ? 1 : node.nodeType === 3 ? (node.textContent?.length ?? 0) : Array.from(node.childNodes).reduce((n, c) => n + lengthOf(c), 0));

function offsetIn(root: Node, target: Node, targetOffset: number): number {
  let count = 0;
  const visit = (node: Node): boolean => {
    if (node === target) {
      if (node.nodeType === 3) count += targetOffset;
      else for (let i = 0; i < targetOffset && i < node.childNodes.length; i++) count += lengthOf(node.childNodes[i] as Node);
      return true;
    }
    if (node.nodeType === 3 || isAtom(node)) {
      count += lengthOf(node);
      return false;
    }
    for (const child of node.childNodes) if (visit(child)) return true;
    return false;
  };
  return visit(root) ? count : 0;
}

function slotOf(scope: Element, node: Node | null, offset: number): { slot: number; offset: number } | null {
  if (!node) return null;
  const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  const slotEl = el?.closest?.("[data-slot]");
  if (!slotEl || !scope.contains(slotEl)) return null;
  const slot = Number(slotEl.getAttribute("data-slot"));
  if (!Number.isInteger(slot)) return null;
  return { slot, offset: offsetIn(slotEl, node, offset) };
}

function readSlotSelection(root: Element): SlotCaret | null {
  const sel = root.ownerDocument.getSelection?.();
  if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !sel.focusNode) return null;
  if (!root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) return null;
  const anchor = slotOf(root, sel.anchorNode, sel.anchorOffset);
  const focus = slotOf(root, sel.focusNode, sel.focusOffset);
  if (!anchor || !focus) return null;
  return { anchorSlot: anchor.slot, anchorOffset: anchor.offset, focusSlot: focus.slot, focusOffset: focus.offset };
}

function slotNode(root: Element, slot: number, offset: number): { node: Node; offset: number } | null {
  const slotEl = root.querySelector(`[data-slot="${slot}"]`);
  if (!slotEl) return null;
  let left = Math.max(0, offset);
  const visit = (node: Node): { node: Node; offset: number } | null => {
    if (node.nodeType === 3) {
      const len = node.textContent?.length ?? 0;
      if (left <= len) return { node, offset: left };
      left -= len;
      return null;
    }
    if (isAtom(node)) {
      const parent = node.parentNode as Node;
      const index = Array.from(parent.childNodes).indexOf(node as ChildNode);
      if (left <= 0) return { node: parent, offset: index };
      left -= 1;
      return left === 0 && !node.nextSibling ? { node: parent, offset: index + 1 } : null;
    }
    for (const child of node.childNodes) {
      const found = visit(child);
      if (found) return found;
    }
    return null;
  };
  return visit(slotEl) ?? { node: slotEl, offset: 0 };
}

/** Merge a content node's className into attrs.class. */
function nodeAttrs(node: UiNode): Record<string, string> {
  const attrs = { ...(node.attrs ?? {}) };
  const merged = mergeClassNames(attrs.class, node.className);
  if (merged) attrs.class = merged;
  else delete attrs.class;
  return attrs;
}

export default UiDom;
