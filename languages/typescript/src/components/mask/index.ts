// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import { uiClient } from "../../interfaces/ui.js";

export type MaskShape = "rect" | "rounded" | "ellipse" | "image";

/**
 * Clips a control's children to its shape (Unity's Mask and RectMask2D): a rectangle, a rounded rectangle,
 * an ellipse, or the alpha of an image. Without showMaskGraphic the control's own background is not drawn,
 * only what it clips (the control's own background and border styles stay untouched while it is shown). softness blurs the edge of a rectangle (RectMask2D softness), in px.
 *
 * @tags ui, unity
 */
export class Mask extends Component {
  shape: MaskShape = "rect";
  /** Corner radius for "rounded", in px. */
  radius = 12;
  /** Image (URL or data: URL) whose alpha is the mask, for "image". */
  image = "";
  /** Draw the control's own background too. */
  showMaskGraphic = true;
  /** Feathered edge, in px (rect and rounded). */
  softness = 0;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  /** The control's own graphic was hidden (so showing it again removes only what this mask set). */
  #hidden = false;

  start(): void {
    this.#apply();
  }

  /** Change any of shape, radius, image, showMaskGraphic, softness. */
  setProps(props: { shape?: MaskShape; radius?: number; image?: string; showMaskGraphic?: boolean; softness?: number }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.#apply();
  }

  #apply(): void {
    const soft = this.softness > 0 && (this.shape === "rect" || this.shape === "rounded");
    const fade = `linear-gradient(to right, transparent, #000 ${this.softness}px, #000 calc(100% - ${this.softness}px), transparent), linear-gradient(to bottom, transparent, #000 ${this.softness}px, #000 calc(100% - ${this.softness}px), transparent)`;
    const maskImage = this.shape === "image" && this.image ? `url("${this.image}")` : soft ? fade : null;
    const graphic: Record<string, string | null> = !this.showMaskGraphic ? { background: "transparent", "border-color": "transparent", "box-shadow": "none" } : this.#hidden ? { background: null, "border-color": null, "box-shadow": null } : {};
    this.#hidden = !this.showMaskGraphic;
    this.#ui.style({
      overflow: "hidden",
      "border-radius": this.shape === "rounded" ? `${this.radius}px` : this.shape === "ellipse" ? "50%" : null,
      "clip-path": this.shape === "ellipse" ? "ellipse(50% 50% at 50% 50%)" : null,
      "mask-image": maskImage,
      "-webkit-mask-image": maskImage,
      "mask-size": this.shape === "image" ? "100% 100%" : null,
      "mask-composite": soft ? "intersect" : null,
      "-webkit-mask-composite": soft ? "source-in" : null,
      ...graphic,
    });
  }
}

export default Mask;
