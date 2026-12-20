// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * Tabs with one page per tab (Delphi's TPageControl with TTabSheet pages; TTabControl and TTabSet when it
 * has no child controls). Child controls of this Thing are the pages, in order; only the page of the
 * picked tab is shown.
 *
 * @tags ui, control, vcl, win32, container
 */
export class Tabs extends Component {
  tabs: string[] = [];
  /** The picked tab (ActivePageIndex / TabIndex). */
  tabIndex = 0;
  position: "top" | "bottom" = "top";
  /** Sent when the person picks another tab: { sender, tabIndex, tab }. */
  onChange: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-tabs" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-tab]" });
  }

  setTabs({ tabs, tabIndex = this.tabIndex }: { tabs: string[]; tabIndex?: number }): void {
    this.tabs = [...tabs];
    this.tabIndex = Math.max(0, Math.min(tabIndex, tabs.length - 1));
    this.#draw();
  }

  setTabIndex({ tabIndex }: { tabIndex: number }): void {
    this.tabIndex = tabIndex;
    this.#draw();
  }

  /** From the ui: a tab header was clicked. */
  uiEvent(e: UiEvent): void {
    const index = Number(e.data?.tab);
    if (!Number.isInteger(index) || index === this.tabIndex) return;
    this.setTabIndex({ tabIndex: index });
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, tabIndex: index, tab: this.tabs[index] ?? "" });
  }

  #draw(): void {
    this.#ui.attrs({ "data-position": this.position });
    this.#ui.content([
      {
        tag: "div",
        attrs: { class: "pc-tabs-header", role: "tablist" },
        children: this.tabs.map((tab, i) => ({ tag: "button", attrs: { type: "button", role: "tab", "data-tab": String(i), "aria-selected": String(i === this.tabIndex) }, text: tab })),
      },
    ]);
    this.#ui.container({ mode: "cards", active: this.tabIndex, padding: this.position === "top" ? { top: 33 } : { bottom: 33 } });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Tabs;
