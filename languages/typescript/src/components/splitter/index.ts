// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, ROOT, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A bar the person drags to resize the control next to it (Delphi's TSplitter). Align the splitter like its
 * target (both "left", both "top"…) and put it after the target; target names the control Thing to resize.
 * Dragging right (or down) makes the target bigger, unless invert is on (for "right" and "bottom" targets).
 *
 * @tags ui, control, vcl, additional
 */
export class Splitter extends Component {
  /** Thing id of the control to resize. */
  target = "";
  /** "vertical" bars resize widths (left/right targets); "horizontal" bars resize heights. */
  direction: "vertical" | "horizontal" = "vertical";
  /** Dragging right/down makes the target smaller (for targets aligned right or bottom). */
  invert = false;
  /** Smallest size the target can be dragged to. */
  minSize = 30;
  /** Sent when a drag ends: { sender, size }. */
  onMoved: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #armed = false;
  #from: number | null = null;
  #startSize = 0;
  #size = 0;

  start(): void {
    this.#ui.mount("div", { class: "pc-splitter", "data-direction": this.direction, role: "separator", "aria-orientation": this.direction });
    this.#ui.listen("pointerdown", this.#me(), "uiEvent", { prevent: true });
    for (const event of ["pointerdown", "pointermove", "pointerup"]) this.#ui.listen(event, this.#me(), "uiEvent", { on: ROOT });
  }

  /** From the target's control: its bounds when a drag starts. */
  onBounds({ bounds }: { bounds?: { width: number; height: number } }): void {
    if (bounds) this.#startSize = this.#size = this.direction === "vertical" ? bounds.width : bounds.height;
  }

  /** From the ui: pointer down on the bar, then moves and release anywhere on the page. */
  uiEvent(e: UiEvent): void {
    if (e.id !== ROOT) {
      this.#armed = true;
      this.#from = null;
      this.send({ thing: this.target, component: "control" }, "getBounds", { reply: this.replyTo("onBounds") });
      return;
    }
    if (!this.#armed) return;
    const at = (this.direction === "vertical" ? e.x : e.y) ?? 0;
    if (e.event === "pointerdown") this.#from = at;
    else if (e.event === "pointermove" && this.#from !== null) {
      const delta = (at - this.#from) * (this.invert ? -1 : 1);
      this.#size = Math.max(this.minSize, this.#startSize + delta);
      this.send({ thing: this.target, component: "control" }, "setBounds", this.direction === "vertical" ? { width: this.#size } : { height: this.#size });
    } else if (e.event === "pointerup") {
      this.#armed = false;
      this.#from = null;
      fire((to, a, p) => this.send(to, a, p), this.onMoved, "onMoved", { sender: this.thingId, size: this.#size });
    }
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Splitter;
