// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import { type ContainerMode, fire, type Handler, uiClient } from "../../interfaces/ui.js";

/**
 * A container for other controls (Delphi's TPanel; TGroupBox with frame "group"; TScrollBox with scroll;
 * TFlowPanel, TGridPanel, TStackPanel, and TCardPanel with layout "flow", "grid", "stack", "cards").
 * Child controls name this Thing as their parent. In "absolute" layout they use their own bounds and
 * align; in the others the panel arranges them in order.
 *
 * @tags ui, control, vcl, standard, additional, container
 */
export class Panel extends Component {
  /** Text in the middle (TPanel) or in the frame (group). */
  caption = "";
  frame: "none" | "raised" | "lowered" | "single" | "group" = "none";
  layout: ContainerMode = "absolute";
  /** Space inside the edges, in pixels. */
  padding = 0;
  /** Space between children (flow, grid, stack). */
  gap = 0;
  /** Columns (grid). */
  columns = 2;
  /** Direction (stack). */
  direction: "vertical" | "horizontal" = "vertical";
  /** The shown child (cards), counted in order. */
  activeCard = 0;
  /** Scroll bars when the children do not fit (TScrollBox). */
  scroll = false;
  /** Sent when the shown card changes: { sender, activeCard }. */
  onCardChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-panel" });
    this.#draw();
  }

  setCaption({ caption }: { caption: string }): void {
    this.caption = caption;
    this.#draw();
  }

  /** Show one child (TCardPanel.ActiveCardIndex). */
  setActiveCard({ index }: { index: number }): void {
    this.activeCard = Math.max(0, index);
    this.#arrange();
    fire((to, a, p) => this.send(to, a, p), this.onCardChange, "onCardChange", { sender: this.thingId, activeCard: this.activeCard });
  }

  /** Change the arrangement: any of layout, padding, gap, columns, direction, scroll, frame. */
  setLayout(props: { layout?: ContainerMode; padding?: number; gap?: number; columns?: number; direction?: "vertical" | "horizontal"; scroll?: boolean; frame?: Panel["frame"] }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.#draw();
  }

  #draw(): void {
    this.#ui.attrs({ "data-frame": this.frame, "data-scroll": this.scroll ? "" : null, role: this.frame === "group" ? "group" : null, "aria-label": this.caption || null });
    const centered = this.caption && this.frame !== "group" && this.layout === "absolute";
    this.#ui.style(centered ? { display: "flex", "align-items": "center", "justify-content": "center" } : { "align-items": null, "justify-content": null });
    this.#ui.content(this.caption ? [this.frame === "group" ? { tag: "span", attrs: { class: "pc-panel-caption" }, text: this.caption } : { tag: "#text", text: this.caption }] : []);
    this.#arrange();
  }

  #arrange(): void {
    const top = this.frame === "group" ? Math.max(this.padding, 12) : this.padding;
    this.#ui.container({ mode: this.layout, padding: { top, right: this.padding, bottom: this.padding, left: this.padding }, gap: this.gap, columns: this.columns, direction: this.direction, active: this.activeCard });
  }
}

export default Panel;
