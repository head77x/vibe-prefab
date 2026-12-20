// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import { uiClient } from "../../interfaces/ui.js";

export type AspectMode = "none" | "widthControlsHeight" | "heightControlsWidth" | "fitInParent" | "envelopeParent";
type Size = { width: number; height: number };

/**
 * Keeps a control at an aspect ratio (Unity's AspectRatioFitter): the width sets the height, the height sets
 * the width, or it fits inside its parent (letterboxed) or covers it (cropped), centered. Keeps checking every
 * update while auto is on, so it follows parent resizes.
 *
 * @tags ui, layout, unity
 */
export class AspectRatioFitter extends Component {
  aspectMode: AspectMode = "fitInParent";
  /** Width / height. */
  aspectRatio = 16 / 9;
  /** Check every update (off: only at the start and on fit). */
  auto = true;
  control: Address = { component: "control" };
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #started = false;

  update(): void {
    if (this.auto || !this.#started) this.fit();
    this.#started = true;
  }

  /** Measure now and resize. */
  fit(): void {
    if (this.aspectMode !== "none") this.#ui.get(this.replyTo("onMeasured"));
  }

  /** Change the mode or ratio, then fit. */
  setProps(props: { aspectMode?: AspectMode; aspectRatio?: number; auto?: boolean }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.fit();
  }

  /** From the ui: the element's bounds and its parent's room. */
  onMeasured({ exists, bounds, parentSize }: { exists: boolean; bounds?: Size & { left: number; top: number }; parentSize?: Size }): void {
    if (!exists || !bounds || !parentSize || !(this.aspectRatio > 0)) return;
    const r = this.aspectRatio;
    let next: { left?: number; top?: number; width: number; height: number };
    switch (this.aspectMode) {
      case "widthControlsHeight":
        next = { width: bounds.width, height: Math.round(bounds.width / r) };
        break;
      case "heightControlsWidth":
        next = { width: Math.round(bounds.height * r), height: bounds.height };
        break;
      case "fitInParent":
      case "envelopeParent": {
        const wide = parentSize.width / Math.max(1, parentSize.height) > r;
        const byHeight = this.aspectMode === "fitInParent" ? wide : !wide;
        const width = Math.round(byHeight ? parentSize.height * r : parentSize.width);
        const height = Math.round(byHeight ? parentSize.height : parentSize.width / r);
        next = { left: Math.round((parentSize.width - width) / 2), top: Math.round((parentSize.height - height) / 2), width, height };
        break;
      }
      default:
        return;
    }
    const same = next.width === bounds.width && next.height === bounds.height && (next.left ?? bounds.left) === bounds.left && (next.top ?? bounds.top) === bounds.top;
    if (!same) this.send(this.control, "setBounds", next);
  }
}

export default AspectRatioFitter;
