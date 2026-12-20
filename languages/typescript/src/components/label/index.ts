// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, uiClient } from "../../interfaces/ui.js";

/**
 * Text on a form (Delphi's TLabel, TStaticText, and TLinkLabel when href is set). Alignment and layout place
 * the text horizontally and vertically inside the label's bounds; wordWrap lets it wrap onto more lines.
 *
 * @tags ui, control, vcl, standard
 */
export class Label extends Component {
  caption = "Label";
  /** Horizontal placement: "left", "center", "right". */
  alignment: "left" | "center" | "right" = "left";
  /** Vertical placement: "top", "center", "bottom". */
  layout: "top" | "center" | "bottom" = "center";
  wordWrap = false;
  /** A link target; the caption becomes a link (TLinkLabel). */
  href = "";
  /** Sent on click: { sender }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-label" });
    this.#draw();
    if (this.onClick) this.#ui.listen("click", this.#me(), "uiEvent");
  }

  setCaption({ caption }: { caption: string }): void {
    this.caption = caption;
    this.#draw();
  }

  /** From the ui: a click. */
  uiEvent(): void {
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId });
  }

  #draw(): void {
    const place = { left: "flex-start", top: "flex-start", center: "center", right: "flex-end", bottom: "flex-end" };
    this.#ui.attrs({ "data-wrap": this.wordWrap ? "" : null });
    this.#ui.style({ "justify-content": place[this.alignment], "align-items": place[this.layout], "text-align": this.alignment, "white-space": this.wordWrap ? "normal" : "nowrap" });
    this.#ui.content(this.href ? [{ tag: "a", attrs: { href: this.href, target: "_blank", rel: "noopener" }, text: this.caption }] : [{ tag: "#text", text: this.caption }]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Label;
