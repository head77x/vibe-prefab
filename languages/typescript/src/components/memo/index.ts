// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A multi-line text field (Delphi's TMemo, and TRichEdit for plain text). Lines.Add is append.
 *
 * @tags ui, control, vcl, standard
 */
export class Memo extends Component {
  text = "";
  placeholder = "";
  readOnly = false;
  /** Wrap long lines (WordWrap); off scrolls sideways. */
  wordWrap = true;
  /** Maximum number of characters; 0 means no limit. */
  maxLength = 0;
  /** Sent as the text changes: { sender, text }. */
  onChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    const attrs: Record<string, string> = { class: "pc-memo", wrap: this.wordWrap ? "soft" : "off" };
    if (this.placeholder) attrs.placeholder = this.placeholder;
    if (this.readOnly) attrs.readonly = "";
    if (this.maxLength > 0) attrs.maxlength = String(this.maxLength);
    this.#ui.mount("textarea", attrs);
    this.#ui.setValue({ value: this.text });
    this.#ui.listen("input", this.#me(), "uiEvent");
  }

  setText({ text }: { text: string }): void {
    this.text = text;
    this.#ui.setValue({ value: text });
  }

  /** Add a line at the end (Lines.Add). */
  append({ line }: { line: string }): void {
    this.setText({ text: this.text ? `${this.text}\n${line}` : line });
  }

  /**
   * Answer the text (reading Text).
   * @replies text: string - The text.
   */
  getText({ reply }: { reply?: Reply }): void {
    this.reply(reply, { text: this.text });
  }

  clear(): void {
    this.setText({ text: "" });
  }

  setReadOnly({ readOnly }: { readOnly: boolean }): void {
    this.readOnly = readOnly;
    this.#ui.attrs({ readonly: readOnly ? "" : null });
  }

  /** From the ui: typing. */
  uiEvent(e: UiEvent): void {
    this.text = e.value ?? "";
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, text: this.text });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Memo;
