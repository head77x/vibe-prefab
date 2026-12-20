// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { normalizePose, type PanelPose, STAGE_MODES, type StageMode, type StagePlaceRequest } from "../../interfaces/stage.js";

type Camera = { x: number; y: number; z: number; yaw: number; pitch: number };
type Placeholder = { element: HTMLElement; marker: Comment; style: string | null; background: string };

const RAD = Math.PI / 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerpCamera = (a: Camera, b: Camera, t: number): Camera => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
  yaw: lerp(a.yaw, a.yaw + (((((b.yaw - a.yaw) % 360) + 540) % 360) - 180), t),
  pitch: lerp(a.pitch, b.pitch, t),
});
/** Direction a panel faces (its normal), for CSS axes: x right, y down, z toward the viewer. */
const normal = (yaw: number, pitch: number) => ({
  x: Math.sin(yaw * RAD) * Math.cos(pitch * RAD),
  y: -Math.sin(pitch * RAD),
  z: Math.cos(yaw * RAD) * Math.cos(pitch * RAD),
});

/**
 * A stage made with CSS 3D transforms (no WebGL, no libraries). Implements the stage interface.
 * In 3D views it moves the panel elements into a perspective "world" and moves that world so the
 * camera looks at a panel; in "flat" it puts every element back exactly where it was.
 * Without a DOM (for example in Node) it keeps its state only.
 */
export class StageCss3d extends Component {
  /** Element that contains the panels; null means document.body. */
  root: HTMLElement | null = null;
  /** Attribute whose value is a panel's id. */
  idAttribute = "data-stage-id";
  /** CSS perspective in pixels; also the camera distance at which a panel shows at its natural size. */
  perspective = 1200;
  /** Panel width in 3D views, in pixels. */
  panelWidth = 1100;
  /** Panel background in 3D views; "" uses the panel's own (or nearest ancestor's) background. */
  panelBackground = "";
  /** Background behind the panels in 3D views. */
  backdrop = "#0b1020";
  /** Screens narrower than this (pixels) show the flat view. */
  fallbackWidth = 720;
  /** Show the flat view when the person asks for reduced motion. */
  respectReducedMotion = true;
  /** Scroll distance per panel in the scroll view, in viewport heights. */
  scrollPerPanel = 1;
  /** Told onFocus({ id }) when the focused panel changes. */
  listeners: Address[] = [];

  #mode: StageMode = "flat";
  #effective: StageMode = "flat";
  #panels = new Map<string, PanelPose>();
  #focus: string | null = null;
  #doc: Document | undefined;
  #rootEl: HTMLElement | undefined;
  #viewport: HTMLElement | undefined;
  #world: HTMLElement | undefined;
  #spacer: HTMLElement | undefined;
  #moved = new Map<string, Placeholder>();
  #camera: Camera = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  #orbit = { yaw: 0, pitch: -8, zoom: 1 };
  #animation = 0;
  #off: (() => void)[] = [];

  start(): void {
    this.#doc = typeof document === "undefined" ? undefined : document;
    this.#rootEl = this.root ?? this.#doc?.body;
  }

  destroy(): void {
    this.#teardown();
  }

  place({ id, pose }: StagePlaceRequest): void {
    if (typeof id !== "string" || id === "") throw new TypeError("Invalid stage panel id: must be a non-empty string.");
    this.#panels.set(id, normalizePose(pose));
    this.#render();
  }

  remove({ id }: { id: string }): void {
    if (!this.#panels.delete(id)) return;
    this.#restore(id);
    if (this.#focus === id) this.#setFocus(null);
    this.#render();
  }

  setView({ mode }: { mode: StageMode }): void {
    if (!STAGE_MODES.includes(mode)) throw new TypeError(`Invalid stage view ${JSON.stringify(mode)}: use "flat", "scroll", or "orbit".`);
    this.#mode = mode;
    this.#render();
  }

  focus({ id }: { id?: string }): void {
    if (id !== undefined && !this.#panels.has(id)) throw new TypeError(`Unknown stage panel "${id}".`);
    this.#setFocus(id ?? null);
    if (this.#effective === "scroll" && id !== undefined) {
      const index = [...this.#panels.keys()].indexOf(id);
      globalThis.scrollTo?.({ top: index * this.#scrollUnit(), behavior: "smooth" });
    } else if (this.#effective === "orbit") {
      this.#flyTo(id ? this.#panelCamera(id) : this.#overviewCamera());
    }
  }

  get({ reply }: { reply?: Reply }): void {
    this.reply(reply, {
      mode: this.#mode,
      effectiveMode: this.#effective,
      panels: [...this.#panels].map(([id, pose]) => ({ id, pose: { ...pose } })),
      focus: this.#focus,
    });
  }

  // ----- rendering -----

  #wanted(): StageMode {
    if (this.#mode === "flat") return "flat";
    if (!this.#doc) return this.#mode; // no DOM: state only
    const narrow = (globalThis.innerWidth ?? Infinity) < this.fallbackWidth;
    const reduced = this.respectReducedMotion && globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    return narrow || reduced ? "flat" : this.#mode;
  }

  #render(): void {
    const next = this.#wanted();
    if (!this.#doc || !this.#rootEl) {
      this.#effective = next;
      return;
    }
    if (next !== this.#effective) {
      this.#teardown();
      this.#effective = next;
      if (next !== "flat") this.#build();
    }
    if (this.#effective === "flat") return;
    for (const id of this.#panels.keys()) this.#adopt(id);
    for (const id of [...this.#moved.keys()]) if (!this.#panels.has(id)) this.#restore(id);
    this.#layoutPanels();
    if (this.#effective === "scroll") {
      (this.#spacer as HTMLElement).style.height = `${Math.max(1, this.#panels.size - 1) * this.#scrollUnit() + (globalThis.innerHeight ?? 800)}px`;
      this.#onScroll();
    } else {
      this.#applyCamera(this.#focus ? this.#panelCamera(this.#focus) : this.#overviewCamera());
    }
  }

  #build(): void {
    const doc = this.#doc as Document;
    const root = this.#rootEl as HTMLElement;
    const viewport = doc.createElement("div");
    viewport.setAttribute("data-stage-viewport", "");
    viewport.style.cssText = `position:fixed;inset:0;overflow:hidden;background:${this.backdrop};perspective:${this.perspective}px;perspective-origin:50% 50%;z-index:0`;
    const world = doc.createElement("div");
    world.setAttribute("data-stage-world", "");
    world.style.cssText = "position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d";
    viewport.append(world);
    root.append(viewport);
    this.#viewport = viewport;
    this.#world = world;
    if (this.#effective === "scroll") {
      const spacer = doc.createElement("div");
      spacer.setAttribute("data-stage-spacer", "");
      spacer.style.cssText = "position:relative;width:1px;pointer-events:none";
      root.append(spacer);
      this.#spacer = spacer;
      const onScroll = () => this.#onScroll();
      globalThis.addEventListener("scroll", onScroll, { passive: true });
      this.#off.push(() => globalThis.removeEventListener("scroll", onScroll));
    } else {
      this.#wireOrbit(viewport);
    }
    const onResize = () => this.#render();
    globalThis.addEventListener("resize", onResize);
    this.#off.push(() => globalThis.removeEventListener("resize", onResize));
  }

  #teardown(): void {
    globalThis.cancelAnimationFrame?.(this.#animation);
    for (const off of this.#off.splice(0)) off();
    for (const id of [...this.#moved.keys()]) this.#restore(id);
    this.#viewport?.remove();
    this.#spacer?.remove();
    this.#viewport = this.#world = this.#spacer = undefined;
  }

  #element(id: string): HTMLElement | undefined {
    const placed = this.#moved.get(id)?.element;
    if (placed) return placed;
    const root = this.#rootEl as HTMLElement;
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(`[${this.idAttribute}]`))) if (el.getAttribute(this.idAttribute) === id) return el;
    return undefined;
  }

  /** Move a panel's element into the 3D world, remembering where it was. */
  #adopt(id: string): void {
    if (this.#moved.has(id)) return;
    const element = this.#element(id);
    if (!element) return;
    const background = this.panelBackground || this.#backgroundOf(element);
    const marker = (this.#doc as Document).createComment(`stage:${id}`);
    element.replaceWith(marker);
    this.#moved.set(id, { element, marker, style: element.getAttribute("style"), background });
    (this.#world as HTMLElement).append(element);
  }

  /** Put a panel's element back exactly where it was, with its original style. */
  #restore(id: string): void {
    const placed = this.#moved.get(id);
    if (!placed) return;
    placed.marker.replaceWith(placed.element);
    if (placed.style === null) placed.element.removeAttribute("style");
    else placed.element.setAttribute("style", placed.style);
    this.#moved.delete(id);
  }

  /** The first non-transparent background on the element or its ancestors (so panels look like the page they came from). */
  #backgroundOf(element: HTMLElement): string {
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      const color = globalThis.getComputedStyle?.(node).backgroundColor ?? "";
      if (color && color !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(color)) return color;
    }
    return "#ffffff";
  }

  #layoutPanels(): void {
    for (const [id, pose] of this.#panels) {
      const placed = this.#moved.get(id);
      if (!placed) continue;
      const { element, background } = placed;
      const original = placed.style ?? "";
      element.setAttribute(
        "style",
        `${original};position:absolute;left:0;top:0;margin:0;width:${this.panelWidth}px;background:${background};border-radius:16px;box-shadow:0 30px 80px rgba(0,0,0,.45);backface-visibility:hidden;transform-origin:0 0;` +
          `transform:translate3d(${pose.x}px,${pose.y}px,${pose.z}px) rotateY(${pose.yaw}deg) rotateX(${pose.pitch}deg) translate(-50%,-50%)`,
      );
    }
  }

  #applyCamera(camera: Camera): void {
    this.#camera = camera;
    if (!this.#world) return;
    const d = this.perspective;
    this.#world.style.transform = `translateZ(${d}px) rotateX(${-camera.pitch}deg) rotateY(${-camera.yaw}deg) translate3d(${-camera.x}px,${-camera.y}px,${-camera.z}px)`;
  }

  /** The camera that shows one panel straight on, as large as fits the screen. */
  #panelCamera(id: string): Camera {
    const pose = this.#panels.get(id) as PanelPose;
    const element = this.#moved.get(id)?.element;
    // Fit to the stage's own viewport (it can be smaller than the window, for example inside an editor).
    const width = this.#viewport?.clientWidth || globalThis.innerWidth || 1280;
    const height = this.#viewport?.clientHeight || globalThis.innerHeight || 800;
    const panelHeight = element?.offsetHeight || height * 0.6;
    const distance = this.perspective * Math.max(1, (this.panelWidth * 1.08) / width, (panelHeight * 1.1) / height);
    const n = normal(pose.yaw, pose.pitch);
    return { x: pose.x + n.x * distance, y: pose.y + n.y * distance, z: pose.z + n.z * distance, yaw: pose.yaw, pitch: pose.pitch };
  }

  /** The orbit camera: around the middle of all panels, just far enough to fit them all (times the wheel zoom). */
  #overviewCamera(): Camera {
    const poses = [...this.#panels.values()];
    const count = Math.max(1, poses.length);
    const c = poses.reduce((s, p) => ({ x: s.x + p.x / count, y: s.y + p.y / count, z: s.z + p.z / count }), { x: 0, y: 0, z: 0 });
    const n = normal(this.#orbit.yaw, this.#orbit.pitch);
    const width = this.#viewport?.clientWidth || globalThis.innerWidth || 1280;
    const height = this.#viewport?.clientHeight || globalThis.innerHeight || 800;
    // Extent across the view (horizontal and vertical) and how far panels stick out toward the camera.
    const across = Math.max(0, ...poses.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
    const up = Math.max(0, ...poses.map((p) => Math.abs(p.y - c.y)));
    const toward = Math.max(0, ...poses.map((p) => (p.x - c.x) * n.x + (p.y - c.y) * n.y + (p.z - c.z) * n.z));
    const fit = this.perspective * Math.max(1, (2 * across + this.panelWidth) / (width * 0.95), (2 * up + this.panelWidth * 0.6) / (height * 0.95));
    const dist = (fit + toward) * this.#orbit.zoom;
    return { x: c.x + n.x * dist, y: c.y + n.y * dist, z: c.z + n.z * dist, yaw: this.#orbit.yaw, pitch: this.#orbit.pitch };
  }

  #flyTo(target: Camera): void {
    if (!this.#world) return;
    globalThis.cancelAnimationFrame?.(this.#animation);
    const from = { ...this.#camera };
    const startTime = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / 700);
      this.#applyCamera(lerpCamera(from, target, ease(t)));
      if (t < 1) this.#animation = globalThis.requestAnimationFrame(step);
    };
    this.#animation = globalThis.requestAnimationFrame(step);
  }

  #scrollUnit(): number {
    return (globalThis.innerHeight ?? 800) * this.scrollPerPanel;
  }

  #onScroll(): void {
    const ids = [...this.#panels.keys()];
    if (ids.length === 0) return;
    const t = Math.max(0, Math.min(ids.length - 1, (globalThis.scrollY ?? 0) / this.#scrollUnit()));
    const i = Math.min(ids.length - 2, Math.floor(t));
    const a = this.#panelCamera(ids[Math.max(0, i)] as string);
    const b = ids.length > 1 ? this.#panelCamera(ids[Math.max(0, i) + 1] as string) : a;
    this.#applyCamera(lerpCamera(a, b, ease(Math.max(0, Math.min(1, t - Math.max(0, i))))));
    const nearest = ids[Math.round(t)] as string;
    if (nearest !== this.#focus) this.#setFocus(nearest);
  }

  #wireOrbit(viewport: HTMLElement): void {
    let drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | undefined;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, yaw: this.#orbit.yaw, pitch: this.#orbit.pitch, moved: false };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      this.#orbit.yaw = drag.yaw - dx * 0.25;
      this.#orbit.pitch = Math.max(-60, Math.min(60, drag.pitch + dy * 0.2));
      this.#setFocus(null);
      globalThis.cancelAnimationFrame?.(this.#animation);
      this.#applyCamera(this.#overviewCamera());
    };
    // Events from inside a shadow root are retargeted to its host, so look at the original target.
    const origin = (e: Event) => (e.composedPath?.()[0] ?? e.target) as Element | null;
    const up = (e: PointerEvent) => {
      const wasDrag = drag?.moved;
      const started = drag !== undefined;
      drag = undefined;
      if (wasDrag || !started) return;
      const target = origin(e)?.closest?.(`[${this.idAttribute}]`);
      const id = target?.getAttribute(this.idAttribute);
      if (id && this.#panels.has(id)) {
        if (this.#focus !== id) this.focus({ id });
      } else {
        this.focus({});
      }
    };
    const click = (e: MouseEvent) => {
      // A click on a panel that is not focused yet only flies to it; links work once it is focused.
      const target = origin(e)?.closest?.(`[${this.idAttribute}]`);
      if (target && target.getAttribute(this.idAttribute) !== this.#focus) e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.#setFocus(null);
      this.#orbit.zoom = Math.max(0.3, Math.min(4, this.#orbit.zoom * (e.deltaY > 0 ? 1.1 : 0.9)));
      globalThis.cancelAnimationFrame?.(this.#animation);
      this.#applyCamera(this.#overviewCamera());
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") this.focus({});
    };
    viewport.addEventListener("pointerdown", down);
    globalThis.addEventListener("pointermove", move);
    globalThis.addEventListener("pointerup", up);
    viewport.addEventListener("click", click, true);
    viewport.addEventListener("wheel", wheel, { passive: false });
    globalThis.addEventListener("keydown", key);
    this.#off.push(() => {
      globalThis.removeEventListener("pointermove", move);
      globalThis.removeEventListener("pointerup", up);
      globalThis.removeEventListener("keydown", key);
    });
  }

  #setFocus(id: string | null): void {
    if (this.#focus === id) return;
    this.#focus = id;
    for (const listener of this.listeners) this.send(listener, "onFocus", { id });
  }
}

export default StageCss3d;
