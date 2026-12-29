// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

type Listener = (event: Event) => void;
/** The parts of an element this component uses. */
export type CaptureElement = {
  requestPointerLock?(options?: { unadjustedMovement?: boolean }): Promise<void> | void;
  requestFullscreen?(options?: { navigationUI?: string }): Promise<void>;
  addEventListener(type: string, listener: Listener, options?: { passive?: boolean }): void;
  removeEventListener(type: string, listener: Listener): void;
};
/** The parts of the page this component uses. */
export type CapturePage = {
  querySelector(selector: string): unknown;
  pointerLockElement?: unknown;
  exitPointerLock?(): void;
  addEventListener(type: string, listener: Listener, options?: { passive?: boolean }): void;
  removeEventListener(type: string, listener: Listener): void;
  defaultView?: { addEventListener(type: string, listener: Listener): void; removeEventListener(type: string, listener: Listener): void } | null;
};
/** navigator.keyboard, in browsers that can hand Escape to a full-screen page. */
export type KeyboardLock = { lock(codes?: string[]): Promise<void>; unlock(): void };

/**
 * Raw keyboard and mouse for a program that takes the whole page over, such as a first-person game or an
 * emulator (input-keyboard gives the few abstract controls of a simple game instead). capture hides and locks the
 * pointer to the element and starts sending every key by its physical code, typed text, mouse movement without
 * edges, buttons, and the wheel; release gives everything back. The browser also ends the lock by itself (the
 * Escape key, another window): then every held key and button is reported up, and onCapture says so. Browsers only
 * allow capture in answer to a click or a key press.
 *
 * @platform browser
 * @tags input, keyboard, mouse, game
 */
export class InputCapture extends Component {
  /** Selector of the element that takes the pointer, usually the game's canvas. */
  selector = "canvas";
  /** Lock the pointer. false captures the keyboard and buttons only, and the pointer stays visible. */
  lockPointer = true;
  /** Ask for mouse movement without the system's pointer acceleration, where the browser can. */
  rawMovement = true;
  /** KeyboardEvent.code values left to the browser. Keys pressed with the Meta (Windows, Command) key always are. */
  passKeys: string[] = ["F5", "F11", "F12"];
  /** Keys the browser hands over while the page is full screen (navigator.keyboard.lock), so Escape reaches the program. */
  lockKeys: string[] = ["Escape"];
  /** Sent for every key: { sender, code, down, repeat }. */
  onKey: Handler | null = null;
  /** Sent for typed text: { sender, text } (one character, as the keyboard layout gives it). */
  onText: Handler | null = null;
  /** Sent for mouse movement: { sender, dx, dy } in CSS pixels. */
  onMove: Handler | null = null;
  /** Sent for every mouse button: { sender, button, down } (0 left, 1 middle, 2 right, 3 back, 4 forward). */
  onButton: Handler | null = null;
  /** Sent when the wheel turns: { sender, steps } (1 per notch, negative is away from the user). */
  onWheel: Handler | null = null;
  /** Sent when capture begins, ends, or is refused: { sender, captured, error? }. */
  onCapture: Handler | null = null;
  /** The page; null means the browser's document. Tests pass a fake. */
  page: CapturePage | null = null;
  /** navigator.keyboard; null means the browser's. Tests pass a fake. */
  keyboard: KeyboardLock | null = null;

  #captured = false;
  #element: CaptureElement | null = null;
  #keys = new Set<string>();
  #buttons = new Set<number>();
  #wheel = 0;

  start(): void {
    this.#page()?.addEventListener("pointerlockchange", this.#onLockChange);
  }

  destroy(): void {
    this.#end();
    this.#page()?.removeEventListener("pointerlockchange", this.#onLockChange);
  }

  /**
   * Take the keyboard and mouse, in answer to a click or a key press. With fullscreen, the page's root (or the
   * given selector) goes full screen first.
   * @replies captured: boolean - Whether the program has them now.
   * @replies error: string - Set when the browser refused.
   */
  capture({ fullscreen = false, reply }: { fullscreen?: boolean | string; reply?: Reply }): void {
    const page = this.#page();
    const element = page?.querySelector(this.selector) as CaptureElement | null | undefined;
    if (!page || !element) return this.reply(reply, { captured: false, error: `no element matches ${this.selector}` });
    // Both requests are made before the first wait: they need the click that is being handled.
    const whole = fullscreen === false ? null : (page.querySelector(fullscreen === true ? "html" : fullscreen) as CaptureElement | null);
    const full = whole?.requestFullscreen?.({ navigationUI: "hide" });
    const lock = this.lockPointer && page.pointerLockElement !== element ? this.#lock(element) : Promise.resolve();
    this.defer(
      (async () => {
        // A refused full screen is no reason not to play.
        await full?.then(() => this.#keyboard()?.lock(this.lockKeys)).catch(() => undefined);
        try {
          await lock;
        } catch (failure) {
          // Going full screen can end or refuse a lock asked for at the same time: once more.
          if (!full) throw failure;
          await this.#lock(element);
        }
        this.#begin(page, element);
      })().then(
        () => this.reply(reply, { captured: true }),
        (failure: unknown) => {
          const error = failure instanceof Error && failure.message ? failure.message : "the browser refused to lock the pointer";
          fire((to, a, p) => this.send(to, a, p), this.onCapture, "onCapture", { sender: this.thingId, captured: false, error });
          this.reply(reply, { captured: false, error });
        },
      ),
    );
  }

  /** Give the keyboard and mouse back. */
  release(): void {
    this.#end();
  }

  async #lock(element: CaptureElement): Promise<void> {
    const page = this.#page();
    if (!element.requestPointerLock || !page) throw new Error("This browser cannot lock the pointer.");
    // Older browsers answer with events instead of a promise.
    const settled = new Promise<void>((resolve, reject) => {
      const done = (ok: boolean) => () => {
        page.removeEventListener("pointerlockchange", locked);
        page.removeEventListener("pointerlockerror", refused);
        ok ? resolve() : reject(new Error("the browser refused to lock the pointer"));
      };
      const locked = done(true);
      const refused = done(false);
      page.addEventListener("pointerlockchange", locked);
      page.addEventListener("pointerlockerror", refused);
    });
    settled.catch(() => undefined);
    try {
      await element.requestPointerLock(this.rawMovement ? { unadjustedMovement: true } : undefined);
    } catch (failure) {
      if (!this.rawMovement || (failure as { name?: unknown } | null)?.name !== "NotSupportedError") throw failure;
      await element.requestPointerLock();
    }
    if (page.pointerLockElement !== element) await settled;
  }

  #begin(page: CapturePage, element: CaptureElement): void {
    if (this.#captured) return;
    this.#captured = true;
    this.#element = element;
    this.#wheel = 0;
    page.addEventListener("keydown", this.#onKeyDown);
    page.addEventListener("keyup", this.#onKeyUp);
    page.addEventListener("mousemove", this.#onMouseMove);
    element.addEventListener("mousedown", this.#onMouseDown);
    page.addEventListener("mouseup", this.#onMouseUp);
    element.addEventListener("wheel", this.#onWheelTurn, { passive: false });
    element.addEventListener("contextmenu", this.#onMenu);
    page.defaultView?.addEventListener("blur", this.#onBlur);
    fire((to, a, p) => this.send(to, a, p), this.onCapture, "onCapture", { sender: this.thingId, captured: true });
  }

  #end(): void {
    const page = this.#page();
    const element = this.#element;
    if (!this.#captured || !page || !element) return;
    this.#captured = false;
    this.#element = null;
    page.removeEventListener("keydown", this.#onKeyDown);
    page.removeEventListener("keyup", this.#onKeyUp);
    page.removeEventListener("mousemove", this.#onMouseMove);
    element.removeEventListener("mousedown", this.#onMouseDown);
    page.removeEventListener("mouseup", this.#onMouseUp);
    element.removeEventListener("wheel", this.#onWheelTurn);
    element.removeEventListener("contextmenu", this.#onMenu);
    page.defaultView?.removeEventListener("blur", this.#onBlur);
    this.#letGo();
    if (page.pointerLockElement === element) page.exitPointerLock?.();
    fire((to, a, p) => this.send(to, a, p), this.onCapture, "onCapture", { sender: this.thingId, captured: false });
  }

  /** Report everything that is held as up: the browser will not tell when it is let go elsewhere. */
  #letGo(): void {
    for (const code of this.#keys) this.#key(code, false, false);
    for (const button of this.#buttons) this.#button(button, false);
    this.#keys.clear();
    this.#buttons.clear();
  }

  #key(code: string, down: boolean, repeat: boolean): void {
    fire((to, a, p) => this.send(to, a, p), this.onKey, "onKey", { sender: this.thingId, code, down, repeat });
  }

  #button(button: number, down: boolean): void {
    fire((to, a, p) => this.send(to, a, p), this.onButton, "onButton", { sender: this.thingId, button, down });
  }

  readonly #onLockChange: Listener = () => {
    if (this.#captured && this.lockPointer && this.#page()?.pointerLockElement !== this.#element) this.#end();
  };

  readonly #onKeyDown: Listener = (event) => {
    const e = event as KeyboardEvent;
    if (e.metaKey || this.passKeys.includes(e.code)) return;
    e.preventDefault();
    if (e.code) {
      this.#keys.add(e.code);
      this.#key(e.code, true, e.repeat);
    }
    // AltGr types characters with both Ctrl and Alt reported as held.
    const plain = (!e.ctrlKey && !e.altKey) || e.getModifierState?.("AltGraph");
    if (plain && !e.isComposing && [...e.key].length === 1) fire((to, a, p) => this.send(to, a, p), this.onText, "onText", { sender: this.thingId, text: e.key });
  };

  readonly #onKeyUp: Listener = (event) => {
    const e = event as KeyboardEvent;
    if (!this.#keys.delete(e.code)) return;
    e.preventDefault();
    this.#key(e.code, false, false);
    // macOS sends no keyup for keys let go while Command is held.
    if (e.key === "Meta") this.#letGo();
  };

  readonly #onMouseMove: Listener = (event) => {
    const { movementX: dx, movementY: dy } = event as MouseEvent;
    if (dx || dy) fire((to, a, p) => this.send(to, a, p), this.onMove, "onMove", { sender: this.thingId, dx, dy });
  };

  readonly #onMouseDown: Listener = (event) => {
    const { button } = event as MouseEvent;
    event.preventDefault();
    this.#buttons.add(button);
    this.#button(button, true);
  };

  readonly #onMouseUp: Listener = (event) => {
    const { button } = event as MouseEvent;
    if (!this.#buttons.delete(button)) return;
    event.preventDefault();
    this.#button(button, false);
  };

  readonly #onWheelTurn: Listener = (event) => {
    const { deltaY, deltaMode } = event as WheelEvent;
    event.preventDefault();
    // A notch is about 100 pixels or 3 lines; touchpads send many small movements that add up to one.
    this.#wheel += deltaMode === 0 ? deltaY / 100 : deltaMode === 1 ? deltaY / 3 : deltaY;
    const steps = Math.trunc(this.#wheel + Math.sign(this.#wheel) * 1e-6);
    if (steps === 0) return;
    this.#wheel -= steps;
    fire((to, a, p) => this.send(to, a, p), this.onWheel, "onWheel", { sender: this.thingId, steps });
  };

  readonly #onMenu: Listener = (event) => event.preventDefault();
  readonly #onBlur: Listener = () => this.#letGo();

  #page(): CapturePage | null {
    return this.page ?? ((globalThis as unknown as { document?: CapturePage }).document ?? null);
  }

  #keyboard(): KeyboardLock | null {
    return this.keyboard ?? ((globalThis as unknown as { navigator?: { keyboard?: KeyboardLock } }).navigator?.keyboard ?? null);
  }
}

export default InputCapture;
