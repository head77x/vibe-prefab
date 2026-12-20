// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/** One section of a status bar. A panel without a width takes the space left. */
export type StatusPanel = { text: string; width?: number };

/**
 * A strip of status text at the bottom of a form (Delphi's TStatusBar). With panels it shows sections;
 * without, one line of simpleText. Usually aligned "bottom".
 *
 * @tags ui, control, vcl, win32
 */
export class StatusBar extends Component {
  panels: StatusPanel[] = [];
  /** The one text shown when there are no panels (SimpleText). */
  simpleText = "";
  /** Sent when a panel is clicked: { sender, index, text }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-statusbar", role: "status" });
    this.#draw();
    if (this.onClick) this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-index]" });
  }

  setPanels({ panels }: { panels: StatusPanel[] }): void {
    this.panels = panels.map((p) => ({ ...p }));
    this.#draw();
  }

  /** Change one panel's text (Panels[i].Text). */
  setPanel({ index, text }: { index: number; text: string }): void {
    const panel = this.panels[index];
    if (!panel) return;
    panel.text = text;
    this.#draw();
  }

  setText({ text }: { text: string }): void {
    this.simpleText = text;
    this.#draw();
  }

  /** From the ui: a panel was clicked. */
  uiEvent(e: UiEvent): void {
    const index = Number(e.data?.index);
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, index, text: this.panels[index]?.text ?? this.simpleText });
  }

  #draw(): void {
    const panels = this.panels.length > 0 ? this.panels : [{ text: this.simpleText }];
    this.#ui.content(panels.map((p, i) => ({ tag: "span", attrs: { "data-index": String(i), ...(p.width ? { style: `width:${p.width}px;flex:0 0 auto` } : { "data-fill": "" }) }, text: p.text })));
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default StatusBar;
