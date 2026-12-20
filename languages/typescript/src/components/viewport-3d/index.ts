// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A control a 3D scene is drawn in (FireMonkey's TViewport3D). It only makes the place: point a renderer at
 * it (renderer-three's containerSelector '[data-ui-id="<this Thing id>"]'), then build the scene with the
 * renderer components (shape-renderer for TCube, TSphere, TCylinder, TCone, TPlane, TDisk, TCapsule,
 * TTorus; transform for TDummy; camera; light). Pointer events report positions in the viewport, for
 * picking or orbiting.
 *
 * @tags ui, fmx, 3d
 */
export class Viewport3d extends Component {
  /** Background behind the scene until the renderer draws (the renderer's own background covers it). */
  color = "#202530";
  /** Pointer events: { sender, x, y, button }. */
  onMouseDown: Handler | null = null;
  onMouseMove: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-viewport", role: "img", "aria-label": "3D view" });
    this.#ui.style({ background: this.color, overflow: "hidden" });
    if (this.onMouseDown) this.#ui.listen("pointerdown", this.#me(), "uiEvent");
    if (this.onMouseMove) this.#ui.listen("pointermove", this.#me(), "uiEvent");
  }

  /** From the ui: pointer events. */
  uiEvent(e: UiEvent): void {
    const [handler, action] = e.event === "pointerdown" ? [this.onMouseDown, "onMouseDown"] : [this.onMouseMove, "onMouseMove"];
    fire((to, a, p) => this.send(to, a, p), handler, action, { sender: this.thingId, x: e.x ?? 0, y: e.y ?? 0, button: e.button ?? 0 });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Viewport3d;
