// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

export type ToastSeverity = "info" | "success" | "warning" | "error";
type Item = { id: string; message: string; severity: ToastSeverity; remaining: number };

/**
 * A stack of short notifications. show adds one; it leaves on its own after duration milliseconds, or when
 * dismiss or clear is called. The Thing needs no control.
 *
 * @tags ui, toast, notification, collaboration
 */
export class Toast extends Component {
  /** How many toasts stay visible; older ones drop off. */
  limit = 5;
  /** Milliseconds before a toast leaves on its own. 0 keeps it until dismiss. */
  duration = 4000;
  /** Sent when a toast leaves: { sender, id }. */
  onDismiss: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #items: Item[] = [];
  #next = 1;

  start(): void {
    this.#ui.mount("div", { class: "pc-toast", role: "status", "aria-live": "polite" });
    this.#layout();
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-dismiss]" });
  }

  update(dt: number): void {
    if (this.#items.length === 0) return;
    const gone: string[] = [];
    for (const item of this.#items) {
      if (item.remaining <= 0) continue;
      item.remaining -= dt * 1000;
      if (item.remaining <= 0) gone.push(item.id);
    }
    for (const id of gone) this.dismiss({ id });
  }

  /** Add a toast. duration defaults to the component's duration; 0 keeps it. */
  show({ message, severity = "info", duration = this.duration, id }: { message: string; severity?: ToastSeverity; duration?: number; id?: string }): void {
    const toastId = id || `t${this.#next++}`;
    this.#items = [...this.#items.filter((item) => item.id !== toastId), { id: toastId, message, severity, remaining: duration }];
    if (this.#items.length > this.limit) this.#items = this.#items.slice(this.#items.length - this.limit);
    this.#draw();
  }

  /** Remove one toast. */
  dismiss({ id }: { id: string }): void {
    const before = this.#items.length;
    this.#items = this.#items.filter((item) => item.id !== id);
    if (this.#items.length === before) return;
    this.#draw();
    fire((to, action, payload) => this.send(to, action, payload), this.onDismiss, "onDismiss", { sender: this.thingId, id });
  }

  /** Remove every toast. */
  clear(): void {
    const ids = this.#items.map((item) => item.id);
    this.#items = [];
    this.#draw();
    for (const id of ids) fire((to, action, payload) => this.send(to, action, payload), this.onDismiss, "onDismiss", { sender: this.thingId, id });
  }

  /** From the ui: a toast's close button. */
  uiEvent(event: UiEvent): void {
    if (event.data?.dismiss) this.dismiss({ id: event.data.dismiss });
  }

  #draw(): void {
    const nodes: UiNode[] = this.#items.map((item) => ({
      tag: "div",
      attrs: { class: "pc-toast-item", "data-severity": item.severity, "data-id": item.id },
      children: [
        { tag: "span", text: item.message },
        { tag: "button", attrs: { type: "button", "data-dismiss": item.id, "aria-label": "Dismiss" }, text: "×" },
      ],
    }));
    this.#ui.content(nodes);
    this.#layout();
  }

  #layout(): void {
    this.send(this.ui, "layout", { id: this.thingId, align: "none", visible: this.#items.length > 0, left: 0, top: 0, width: 320, height: Math.max(48, this.#items.length * 56) });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Toast;
