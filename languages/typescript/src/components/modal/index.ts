// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * An overlay dialog or a slide-over drawer. Child controls name this Thing as their parent. open shows it;
 * close, the backdrop, or Escape hides it.
 *
 * @tags ui, control, dialog, modal, collaboration
 */
export class Modal extends Component {
  title = "";
  /** dialog is centred; drawer slides in from the side. */
  mode: "dialog" | "drawer" = "dialog";
  /** Which edge a drawer uses. */
  side: "left" | "right" = "right";
  openOnStart = false;
  closeOnBackdrop = true;
  closeOnEscape = true;
  /** Sent when the modal closes: { sender, reason }. */
  onClose: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #open = false;

  start(): void {
    this.#ui.mount("div", { class: "pc-modal", role: "dialog", "aria-modal": "true", tabindex: "-1" });
    this.#ui.container({ mode: "absolute" });
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-backdrop], [data-close]" });
    this.#ui.listen("keydown", this.#me(), "uiEvent");
    this.send(this.ui, "listen", { id: "@root", event: "keydown", to: this.#me(), action: "uiEvent" });
    if (this.openOnStart) this.open({});
    else this.#draw(false);
  }

  /** Show the modal. */
  open({ title }: { title?: string } = {}): void {
    if (title !== undefined) this.title = title;
    this.#open = true;
    this.#draw(true);
    this.#ui.focus();
  }

  /** Hide the modal. */
  close({ reason = "close" }: { reason?: string } = {}): void {
    if (!this.#open) return;
    this.#open = false;
    this.#draw(false);
    fire((to, action, payload) => this.send(to, action, payload), this.onClose, "onClose", { sender: this.thingId, reason });
  }

  setTitle({ title }: { title: string }): void {
    this.title = title;
    this.#draw(this.#open);
  }

  /** From the ui: backdrop, close button, and Escape. */
  uiEvent(event: UiEvent): void {
    if (!this.#open) return;
    if (event.event === "keydown" && event.key === "Escape" && this.closeOnEscape) return this.close({ reason: "escape" });
    if (event.data?.close !== undefined) return this.close({ reason: "close" });
    if (event.data?.backdrop !== undefined && this.closeOnBackdrop) this.close({ reason: "backdrop" });
  }

  #draw(visible: boolean): void {
    this.#ui.attrs({ "data-mode": this.mode, "data-side": this.mode === "drawer" ? this.side : null, "aria-label": this.title || "Dialog" });
    this.#ui.content([
      { tag: "div", attrs: { class: "pc-modal-backdrop", "data-backdrop": "" } },
      {
        tag: "div",
        attrs: { class: "pc-modal-panel", role: "document" },
        children: [
          {
            tag: "header",
            children: [
              { tag: "h2", text: this.title },
              { tag: "button", attrs: { type: "button", "data-close": "", "aria-label": "Close" }, text: "×" },
            ],
          },
        ],
      },
    ]);
    this.send(this.ui, "layout", { id: this.thingId, align: "client", visible });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Modal;
