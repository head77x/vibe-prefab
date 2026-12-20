// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { type DrawCommand, fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A surface to draw on (Delphi's TPaintBox and its Canvas). OnPaint is fired at start and by invalidate;
 * the handler answers with draw commands. Pointer events report positions inside the box (OnMouseDown,
 * OnMouseMove, OnMouseUp).
 *
 * @tags ui, control, vcl, system
 */
export class PaintBox extends Component {
  /** Background color the box is cleared to before OnPaint. */
  color = "#ffffff";
  /** Sent when the box needs painting: { sender }. */
  onPaint: Handler | null = null;
  /** Pointer events: { sender, x, y, button, shift, ctrl, alt }. */
  onMouseDown: Handler | null = null;
  onMouseMove: Handler | null = null;
  onMouseUp: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("canvas", { class: "pc-paint" });
    if (this.onMouseDown) this.#ui.listen("pointerdown", this.#me(), "uiEvent");
    if (this.onMouseMove) this.#ui.listen("pointermove", this.#me(), "uiEvent");
    if (this.onMouseUp) this.#ui.listen("pointerup", this.#me(), "uiEvent");
    this.invalidate();
  }

  /** Run drawing commands (Canvas.FillRect, LineTo, Ellipse, TextOut…). */
  draw({ commands }: { commands: DrawCommand[] }): void {
    this.#ui.draw(commands);
  }

  /** Clear the box to its color (or another). */
  clear({ color = this.color }: { color?: string }): void {
    this.#ui.draw([{ op: "clear", color }]);
  }

  /** Clear and ask for painting again (Invalidate / Repaint). */
  invalidate(): void {
    this.clear({});
    fire((to, a, p) => this.send(to, a, p), this.onPaint, "onPaint", { sender: this.thingId });
  }

  /** From the ui: pointer events. */
  uiEvent(e: UiEvent): void {
    const handler = { pointerdown: this.onMouseDown, pointermove: this.onMouseMove, pointerup: this.onMouseUp }[e.event] ?? null;
    const action = { pointerdown: "onMouseDown", pointermove: "onMouseMove", pointerup: "onMouseUp" }[e.event] ?? e.event;
    fire((to, a, p) => this.send(to, a, p), handler, action, { sender: this.thingId, x: e.x ?? 0, y: e.y ?? 0, button: e.button ?? 0, shift: !!e.shift, ctrl: !!e.ctrl, alt: !!e.alt });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default PaintBox;
