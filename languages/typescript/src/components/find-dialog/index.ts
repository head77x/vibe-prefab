// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

/**
 * A small floating box that asks what to find, and with replace on, what to replace it with (Delphi's
 * TFindDialog and TReplaceDialog). It does not search by itself: OnFind and OnReplace carry what the person
 * asked for, and the handler searches. The Thing needs no control; left and top place the box on the page.
 *
 * @tags system, vcl, dialogs
 */
export class FindDialog extends Component {
  replace = false;
  findText = "";
  replaceText = "";
  matchCase = false;
  wholeWord = false;
  /** Search towards the start (frDown off). */
  up = false;
  left = 16;
  top = 16;
  /** Sent by Find Next and Enter: { sender, findText, matchCase, wholeWord, up }. */
  onFind: Handler | null = null;
  /** Sent by Replace and Replace All: { sender, findText, replaceText, matchCase, wholeWord, up, all }. */
  onReplace: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-find", role: "dialog", "aria-label": this.replace ? "Replace" : "Find" });
    this.#draw();
    this.#layout(false);
    this.#ui.listen("input", this.#me(), "uiEvent", { selector: "[data-field]" });
    this.#ui.listen("change", this.#me(), "uiEvent", { selector: "[data-field]" });
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-button]" });
    this.#ui.listen("keydown", this.#me(), "uiEvent");
  }

  /** Open the box (Execute). */
  execute(): void {
    this.#draw();
    this.#layout(true);
    this.#ui.focus();
  }

  closeDialog(): void {
    this.#layout(false);
  }

  /** From the ui: typing, ticking options, buttons, Enter and Escape. */
  uiEvent(e: UiEvent): void {
    const field = e.data?.field;
    if ((e.event === "input" || e.event === "change") && field) {
      if (field === "findText" || field === "replaceText") this[field] = e.value ?? "";
      else if (field === "matchCase" || field === "wholeWord" || field === "up") this[field] = !!e.checked;
      return;
    }
    const button = e.event === "click" ? e.data?.button : e.key === "Enter" ? "find" : e.key === "Escape" ? "close" : undefined;
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    const asked = { sender: this.thingId, findText: this.findText, matchCase: this.matchCase, wholeWord: this.wholeWord, up: this.up };
    if (button === "find") fire(send, this.onFind, "onFind", asked);
    else if (button === "replace" || button === "replaceAll") fire(send, this.onReplace, "onReplace", { ...asked, replaceText: this.replaceText, all: button === "replaceAll" });
    else if (button === "close") this.closeDialog();
  }

  #draw(): void {
    const text = (label: string, field: "findText" | "replaceText"): UiNode => ({ tag: "label", children: [{ tag: "span", text: label }, { tag: "input", attrs: { type: "text", "data-field": field, value: this[field] } }] });
    const check = (label: string, field: "matchCase" | "wholeWord" | "up"): UiNode => ({ tag: "label", children: [{ tag: "input", attrs: { type: "checkbox", "data-field": field, ...(this[field] ? { checked: "" } : {}) } }, { tag: "span", text: label }] });
    const button = (label: string, name: string): UiNode => ({ tag: "button", attrs: { type: "button", "data-button": name }, text: label });
    this.#ui.content([
      text("Find what", "findText"),
      ...(this.replace ? [text("Replace with", "replaceText")] : []),
      { tag: "div", attrs: { style: "display:flex;gap:12px;flex-wrap:wrap" }, children: [check("Match case", "matchCase"), check("Whole word", "wholeWord"), check("Up", "up")] },
      { tag: "footer", children: [button("Find Next", "find"), ...(this.replace ? [button("Replace", "replace"), button("Replace All", "replaceAll")] : []), button("Close", "close")] },
    ]);
  }

  #layout(visible: boolean): void {
    this.send(this.ui, "layout", { id: this.thingId, align: "none", left: this.left, top: this.top, width: 320, height: 0, visible });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default FindDialog;
