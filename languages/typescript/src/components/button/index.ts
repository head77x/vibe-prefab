// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, ROOT, type UiEvent, type UiNode, type UiVariant, uiClient } from "../../interfaces/ui.js";

/** An icon is drawn as an image when it looks like a URL or file name, otherwise as text (an emoji, a symbol). */
export function iconNode(icon: string): UiNode[] {
  if (!icon) return [];
  return /^(data:|https?:|blob:|\.{0,2}\/)|\.(png|svg|jpe?g|gif|webp|ico)$/i.test(icon) ? [{ tag: "img", attrs: { src: icon, alt: "" } }] : [{ tag: "span", attrs: { "aria-hidden": "true" }, text: icon }];
}

/**
 * A push button (Delphi's TButton; TBitBtn with an icon; TSpeedButton with flat, toggle, and down). The
 * icon can come from an image list (images + imageName, like ImageIndex). A "default" button is also
 * clicked by Enter anywhere on the page, a "cancel" button by Escape. OnClick carries the modal result,
 * so it can go straight to a form's close action.
 *
 * @tags ui, control, vcl, standard
 */
export class Button extends Component {
  caption = "Button";
  /** An image URL (or data: URL), or short text such as an emoji, shown with the caption (Glyph). */
  icon = "";
  /** Where the icon goes: "left" of the caption or on "top" of it. */
  iconPosition: "left" | "top" = "left";
  /** No border until hovered (TSpeedButton.Flat). */
  flat = false;
  /** Stays down when clicked until clicked again (TSpeedButton with AllowAllUp). */
  toggle = false;
  /** Pressed state of a toggle button. */
  down = false;
  /** Sent with OnClick, such as "ok" or "cancel" (ModalResult). */
  modalResult = "";
  /** "default" is also clicked by Enter, "cancel" by Escape (Default / Cancel). */
  kind: "normal" | "default" | "cancel" = "normal";
  /** Visual intent: default, primary, secondary, ghost, or danger. */
  variant: UiVariant = "default";
  /** An image list to take the icon from, by imageName (Images + ImageIndex). */
  images: Address | null = null;
  imageName = "";
  /** Sent on click: { sender, modalResult, down }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("button", { class: "pc-button", type: "button" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent");
    if (this.kind !== "normal") this.#ui.listen("keydown", this.#me(), "uiEvent", { on: ROOT });
    if (this.images && this.imageName) this.send(this.images, "get", { name: this.imageName, reply: this.replyTo("onImage") });
  }

  setCaption({ caption }: { caption: string }): void {
    this.caption = caption;
    this.#draw();
  }

  setIcon({ icon }: { icon: string }): void {
    this.icon = icon;
    this.#draw();
  }

  setDown({ down }: { down: boolean }): void {
    this.down = down;
    this.#draw();
  }

  /** Change the visual intent. */
  setVariant({ variant }: { variant: UiVariant }): void {
    this.variant = variant;
    this.#draw();
  }

  /** Act as if clicked (Delphi's Click method). */
  click(): void {
    if (this.toggle) this.setDown({ down: !this.down });
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, modalResult: this.modalResult, down: this.down });
  }

  /** From the image list: the icon's source. */
  onImage({ src }: { src?: string }): void {
    if (src) this.setIcon({ icon: src });
  }

  /** From the ui: a click, or a page key for default and cancel buttons. */
  uiEvent(e: UiEvent): void {
    if (e.event === "click") return this.click();
    if ((this.kind === "default" && e.key === "Enter") || (this.kind === "cancel" && e.key === "Escape")) this.click();
  }

  #draw(): void {
    this.#ui.attrs({ "data-flat": this.flat ? "" : null, "data-icon-position": this.iconPosition, "aria-pressed": this.toggle ? String(this.down) : null, "data-variant": this.variant === "default" ? null : this.variant });
    this.#ui.content([...iconNode(this.icon), ...(this.caption ? [{ tag: "span", text: this.caption }] : [])]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Button;
