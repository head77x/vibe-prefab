// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, uiClient } from "../../interfaces/ui.js";
import { assetUrls } from "../asset-library/index.js";

/**
 * A picture (Delphi's TImage; FMX's TImage). Stretch picks how it fits: "none" at its own size, "fit"
 * whole and in proportion (Proportional), "fill" covering the bounds, "stretch" to the bounds exactly.
 * The picture can come from an image list by name (images + imageName).
 *
 * @tags ui, control, vcl, additional
 */
export class Image extends Component {
  /** A URL, a data: URL, or an "asset:<id>" reference resolved through assets. */
  src = "";
  stretch: "none" | "fit" | "fill" | "stretch" = "fit";
  /** Text for screen readers. */
  alt = "";
  images: Address | null = null;
  imageName = "";
  /** Sent on click: { sender }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };
  /** The asset library that resolves "asset:<id>" sources. */
  assets: Address | null = { thing: "assets", component: "assets" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  readonly #assets = assetUrls((to, action, payload) => this.send(to, action, payload), () => this.assets, (action) => this.replyTo(action));

  start(): void {
    this.#ui.mount("div", { class: "pc-image" });
    this.#draw();
    if (this.onClick) this.#ui.listen("click", this.#me(), "uiEvent");
    if (this.images && this.imageName) this.send(this.images, "get", { name: this.imageName, reply: this.replyTo("onImage") });
  }

  /** Show another picture (Picture.LoadFromFile). */
  load({ src }: { src: string }): void {
    this.src = src;
    this.#draw();
  }

  /** From the image list: the picture's source. */
  onImage({ src }: { src?: string }): void {
    if (src) this.load({ src });
  }

  /** From the asset library: the URL behind an "asset:<id>" source. */
  onAsset(answer: { urls?: Record<string, string> }): void {
    if (this.#assets.answer(answer)) this.#draw();
  }

  /** From the ui: a click. */
  uiEvent(): void {
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId });
  }

  #draw(): void {
    const fit = { none: "none", fit: "contain", fill: "cover", stretch: "fill" }[this.stretch];
    const src = this.#assets.url(this.src);
    this.#ui.content(src ? [{ tag: "img", attrs: { src, alt: this.alt, style: `object-fit:${fit}`, draggable: "false" } }] : []);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Image;
