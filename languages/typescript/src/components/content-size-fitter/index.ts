// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import { uiClient } from "../../interfaces/ui.js";

export type FitMode = "unconstrained" | "preferredSize";
type Size = { width: number; height: number };

/**
 * Sizes a control to its content (Unity's ContentSizeFitter): each direction either stays as it is
 * ("unconstrained") or follows the content's preferred size (its text on one line and how far its child
 * controls reach, as the ui measures it), clamped to min and max. Fits on its first update and on fit;
 * with auto it keeps checking every update and resizes when the content changes.
 *
 * @tags ui, layout, unity
 */
export class ContentSizeFitter extends Component {
  horizontalFit: FitMode = "preferredSize";
  verticalFit: FitMode = "preferredSize";
  /** Extra space added around the content, in px. */
  padding = 0;
  minWidth = 0;
  minHeight = 0;
  /** 0 means no limit. */
  maxWidth = 0;
  maxHeight = 0;
  /** Check the content every update (off: only at the start and on fit). */
  auto = true;
  control: Address = { component: "control" };
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #started = false;

  update(): void {
    if (this.auto || !this.#started) this.fit();
    this.#started = true;
  }

  /** Measure the content now and resize. */
  fit(): void {
    this.#ui.get(this.replyTo("onMeasured"));
  }

  /** Change the fit modes or limits, then fit. */
  setProps(props: { horizontalFit?: FitMode; verticalFit?: FitMode; padding?: number; minWidth?: number; minHeight?: number; maxWidth?: number; maxHeight?: number; auto?: boolean }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.fit();
  }

  /** From the ui: the element's bounds and preferred size. */
  onMeasured({ exists, bounds, preferred }: { exists: boolean; bounds?: Size; preferred?: Size }): void {
    if (!exists || !bounds || !preferred) return;
    const clamp = (v: number, min: number, max: number) => Math.max(min, max > 0 ? Math.min(max, v) : v);
    const width = this.horizontalFit === "preferredSize" ? clamp(Math.ceil(preferred.width + 2 * this.padding), this.minWidth, this.maxWidth) : bounds.width;
    const height = this.verticalFit === "preferredSize" ? clamp(Math.ceil(preferred.height + 2 * this.padding), this.minHeight, this.maxHeight) : bounds.height;
    if (width !== bounds.width || height !== bounds.height) this.send(this.control, "setBounds", { width, height });
  }
}

export default ContentSizeFitter;
