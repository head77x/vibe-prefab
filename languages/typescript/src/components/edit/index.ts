// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

/**
 * Format typed text with an edit mask (TMaskEdit's EditMask, simplified): "0" a digit, "L" a letter, "A" a
 * letter or digit, "?" any character; anything else is a literal that is filled in automatically.
 */
export function applyMask(mask: string, raw: string): string {
  const slots: Record<string, RegExp> = { "0": /\d/, L: /\p{L}/u, A: /[\p{L}\d]/u, "?": /./u };
  const literals = new Set([...mask].filter((c) => !slots[c]));
  const chars = [...raw].filter((c) => !literals.has(c));
  let out = "";
  for (const m of mask) {
    if (chars.length === 0) break;
    const slot = slots[m];
    if (!slot) {
      out += m;
      continue;
    }
    while (chars.length > 0 && !slot.test(chars[0] as string)) chars.shift();
    const next = chars.shift();
    if (next === undefined) break;
    out += next;
  }
  return out;
}

/**
 * A one-line text field (Delphi's TEdit; TMaskEdit with mask; TLabeledEdit with label; TNumberBox and
 * TSpinEdit with kind "number", min, max, step; TSearchBox with kind "search" and OnSubmit).
 *
 * @tags ui, control, vcl, standard
 */
export class Edit extends Component {
  text = "";
  /** Grey text shown while empty (TextHint). */
  placeholder = "";
  kind: "text" | "password" | "number" | "search" | "email" | "url" | "tel" = "text";
  readOnly = false;
  /** Maximum number of characters; 0 means no limit. */
  maxLength = 0;
  /** Edit mask: 0 digit, L letter, A letter or digit, ? any, other characters literal. "" means none. */
  mask = "";
  /** Limits and step for kind "number"; null means none. */
  min: number | null = null;
  max: number | null = null;
  step: number | null = null;
  /** A caption shown with the field (TLabeledEdit). */
  label = "";
  labelPosition: "above" | "left" = "above";
  /** HTML autocomplete token, such as email or one-time-code. Empty leaves the browser default. */
  autocomplete = "";
  /** HTML inputmode, such as numeric. Empty leaves the browser default. */
  inputMode = "";
  /** Sent as the text changes: { sender, text }. */
  onChange: Handler | null = null;
  /** Sent when Enter is pressed: { sender, text } (TSearchBox.OnInvokeSearch). */
  onSubmit: Handler | null = null;
  /** Sent for every key pressed in the field: { sender, key, ctrl, shift, alt }. */
  onKeyDown: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-edit" });
    this.#draw();
    this.#ui.listen("input", this.#me(), "uiEvent");
    this.#ui.listen("keydown", this.#me(), "uiEvent");
  }

  setText({ text }: { text: string }): void {
    this.text = this.mask ? applyMask(this.mask, text) : text;
    this.#ui.setValue({ value: this.text });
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

  /** Give the field keyboard focus (SetFocus). */
  setFocus(): void {
    this.#ui.focus();
  }

  /** Change how the field looks and behaves: any of placeholder, kind, readOnly, maxLength, mask, min, max, step, label, autocomplete, inputMode. */
  setProps(props: { placeholder?: string; kind?: Edit["kind"]; readOnly?: boolean; maxLength?: number; mask?: string; min?: number | null; max?: number | null; step?: number | null; label?: string; autocomplete?: string; inputMode?: string }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined && k in this) (this as Record<string, unknown>)[k] = v;
    this.#draw();
  }

  /** From the ui: typing and keys. */
  uiEvent(e: UiEvent): void {
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    if (e.event === "input") {
      const raw = e.value ?? "";
      this.text = this.mask ? applyMask(this.mask, raw) : raw;
      if (this.text !== raw) this.#ui.setValue({ value: this.text });
      return fire(send, this.onChange, "onChange", { sender: this.thingId, text: this.text });
    }
    if (e.key === "Enter") fire(send, this.onSubmit, "onSubmit", { sender: this.thingId, text: this.text });
    fire(send, this.onKeyDown, "onKeyDown", { sender: this.thingId, key: e.key, ctrl: !!e.ctrl, shift: !!e.shift, alt: !!e.alt });
  }

  #draw(): void {
    const attrs: Record<string, string> = { type: this.kind, value: this.text };
    if (this.placeholder) attrs.placeholder = this.placeholder;
    if (this.readOnly) attrs.readonly = "";
    if (this.maxLength > 0) attrs.maxlength = String(this.maxLength);
    if (this.mask) attrs.maxlength = String(this.mask.length);
    for (const k of ["min", "max", "step"] as const) if (this[k] !== null) attrs[k] = String(this[k]);
    if (this.label) attrs["aria-label"] = this.label;
    if (this.autocomplete) attrs.autocomplete = this.autocomplete;
    if (this.inputMode) attrs.inputmode = this.inputMode;
    const nodes: UiNode[] = [...(this.label ? [{ tag: "span", text: this.label }] : []), { tag: "input", attrs }];
    this.#ui.attrs({ "data-label-position": this.label ? this.labelPosition : null });
    this.#ui.content(nodes);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Edit;
