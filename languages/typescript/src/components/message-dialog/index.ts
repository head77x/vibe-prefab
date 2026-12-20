// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

type Request = { message: string; title: string; kind: "info" | "warning" | "error" | "confirm"; buttons: string[]; input?: string; reply?: Reply };

const ICONS = { info: "ℹ️", warning: "⚠️", error: "⛔", confirm: "❓" };

/**
 * Message boxes over the whole page (Delphi's ShowMessage, MessageDlg, InputBox / InputQuery, and
 * TTaskDialog). show opens one; the answer comes back to its reply as { button, value } when the person
 * presses a button (Enter presses the first, Escape the last). Requests made while one is open wait their
 * turn. The Thing needs no control.
 *
 * @tags system, vcl, dialogs
 */
export class MessageDialog extends Component {
  /** Title used when show gives none (Application.Title). */
  title = "";
  /** Sent for every answer too: { sender, button, value }. */
  onClose: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  readonly #queue: Request[] = [];
  #value = "";

  start(): void {
    this.#ui.mount("div", { class: "pc-dialog", role: "alertdialog", "aria-modal": "true", tabindex: "-1" });
    this.#layout(false);
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-button]" });
    this.#ui.listen("input", this.#me(), "uiEvent", { selector: "input" });
    this.#ui.listen("keydown", this.#me(), "uiEvent");
  }

  /**
   * Show a message. buttons are their captions ("OK", "Cancel", "Yes", "No"…); input shows a text field
   * starting with that text (InputBox).
   * @replies button: string - The caption of the pressed button.
   * @replies value: string - The text field's text (with input).
   */
  show({ message, title = this.title, kind = "info", buttons = ["OK"], input, reply }: { message: string; title?: string; kind?: Request["kind"]; buttons?: string[]; input?: string; reply?: Reply }): void {
    this.#queue.push({ message, title, kind, buttons: buttons.length > 0 ? [...buttons] : ["OK"], ...(input !== undefined ? { input } : {}), ...(reply ? { reply } : {}) });
    if (this.#queue.length === 1) this.#open();
  }

  /** Press a button of the open message, by caption (as if the person did). */
  press({ button }: { button: string }): void {
    const current = this.#queue.shift();
    if (!current) return;
    const answer = { button, value: current.input !== undefined ? this.#value : "" };
    this.reply(current.reply, answer);
    fire((to, a, p) => this.send(to, a, p), this.onClose, "onClose", { sender: this.thingId, ...answer });
    if (this.#queue.length > 0) this.#open();
    else this.#layout(false);
  }

  /** From the ui: buttons, typing, and Enter / Escape. */
  uiEvent(e: UiEvent): void {
    const current = this.#queue[0];
    if (!current) return;
    if (e.event === "input") this.#value = e.value ?? "";
    else if (e.event === "click" && e.data?.button !== undefined) this.press({ button: e.data.button });
    else if (e.key === "Enter") this.press({ button: current.buttons[0] as string });
    else if (e.key === "Escape") this.press({ button: current.buttons[current.buttons.length - 1] as string });
  }

  #open(): void {
    const r = this.#queue[0] as Request;
    this.#value = r.input ?? "";
    const nodes: UiNode[] = [
      { tag: "h2", children: [{ tag: "span", attrs: { "aria-hidden": "true" }, text: ICONS[r.kind] }, { tag: "#text", text: r.title || { info: "Information", warning: "Warning", error: "Error", confirm: "Confirm" }[r.kind] }] },
      { tag: "p", text: r.message },
      ...(r.input !== undefined ? [{ tag: "input", attrs: { type: "text", value: r.input, autofocus: "" } }] : []),
      { tag: "footer", children: r.buttons.map((b) => ({ tag: "button", attrs: { type: "button", "data-button": b }, text: b })) },
    ];
    this.#ui.content([{ tag: "div", attrs: { class: "pc-dialog-box", tabindex: "-1" }, children: nodes }]);
    this.#layout(true);
    this.#ui.focus();
  }

  #layout(visible: boolean): void {
    this.send(this.ui, "layout", { id: this.thingId, align: "client", visible });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default MessageDialog;
