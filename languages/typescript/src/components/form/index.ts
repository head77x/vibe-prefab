// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, ROOT, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A window (Delphi's TForm): a title bar with a caption and a close button, and a client area its child
 * controls are aligned in. Put it on a Thing with a control (the form's bounds). close hides the form and
 * fires OnClose with a modal result, so a button's OnClick can close it ({ action: "close" } handler).
 * showModal dims the rest of the page while the form is shown.
 *
 * @tags ui, control, vcl, standard
 */
export class Form extends Component {
  caption = "Form";
  /** "dialog" has a title bar; "none" has no frame or title (a page or a frame inside another control). */
  borderStyle: "dialog" | "none" = "dialog";
  /** Shows the close button in the title bar (biSystemMenu). */
  closable = true;
  /** Dims the rest of the page while shown (ShowModal). */
  modal = false;
  /** The control component of this Thing, which close hides and showModal shows. */
  control: Address = { component: "control" };
  /** Sent when the form closes: { sender, modalResult }. */
  onClose: Handler | null = null;
  /** Keys pressed anywhere on the page (KeyPreview + OnKeyDown): { sender, key, ctrl, shift, alt }. */
  onKeyDown: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-form" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-close]" });
    if (this.onKeyDown) this.#ui.listen("keydown", this.#me(), "uiEvent", { on: ROOT });
  }

  setCaption({ caption }: { caption: string }): void {
    this.caption = caption;
    this.#draw();
  }

  /** Hide the form and fire OnClose (Close, or a button with ModalResult). */
  close({ modalResult = "" }: { modalResult?: string }): void {
    this.send(this.control, "hide");
    fire((to, a, p) => this.send(to, a, p), this.onClose, "onClose", { sender: this.thingId, modalResult });
  }

  /** Show the form above everything else, dimming the page (ShowModal). */
  showModal(): void {
    this.modal = true;
    this.#draw();
    this.send(this.control, "show");
  }

  /** From the ui: the close button, or a key while KeyPreview is on. */
  uiEvent(e: UiEvent): void {
    if (e.event === "click") return this.close({ modalResult: "cancel" });
    fire((to, a, p) => this.send(to, a, p), this.onKeyDown, "onKeyDown", { sender: this.thingId, key: e.key, ctrl: !!e.ctrl, shift: !!e.shift, alt: !!e.alt });
  }

  #draw(): void {
    const titled = this.borderStyle === "dialog";
    this.#ui.attrs({ "data-border": this.borderStyle, "data-modal": this.modal ? "" : null, role: titled ? "dialog" : null, "aria-label": this.caption });
    this.#ui.content(
      titled
        ? [{ tag: "div", attrs: { class: "pc-form-title" }, children: [{ tag: "span", text: this.caption }, ...(this.closable ? [{ tag: "button", attrs: { type: "button", "data-close": "", "aria-label": "Close" }, text: "✕" }] : [])] }]
        : [],
    );
    this.#ui.container({ mode: "absolute", padding: { top: titled ? 32 : 0 } });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Form;
