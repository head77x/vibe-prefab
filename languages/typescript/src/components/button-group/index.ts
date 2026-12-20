// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";
import { iconNode } from "../button/index.js";

/**
 * One entry of a button group. A "check" button stays down when clicked; check buttons with the same group
 * exclude each other (Grouped). A "separator" is a gap. Category starts a titled section (TCategoryButtons).
 */
export type GroupButton = { name: string; caption?: string; icon?: string; hint?: string; kind?: "button" | "check" | "separator"; group?: string; down?: boolean; enabled?: boolean; category?: string };

/**
 * A row (or column) of buttons that one component draws (Delphi's TToolBar with TToolButton; TButtonGroup;
 * TCategoryButtons; TActionToolBar). OnClick names the button, so one handler serves all of them; a
 * button's name can also be an action-list action name (see action-list's execute).
 *
 * @tags ui, control, vcl, win32, additional
 */
export class ButtonGroup extends Component {
  buttons: GroupButton[] = [];
  orientation: "horizontal" | "vertical" = "horizontal";
  /** Show captions (ShowCaptions); off shows icons only. */
  showCaptions = true;
  /** Wrap onto more rows when the buttons do not fit (Wrapable). */
  wrap = false;
  /** Sent when a button is clicked: { sender, name, index, down }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-buttons", role: "toolbar" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-name]" });
  }

  setButtons({ buttons }: { buttons: GroupButton[] }): void {
    this.buttons = buttons.map((b) => ({ ...b }));
    this.#draw();
  }

  /** Press or release a check button (Down). */
  setDown({ name, down }: { name: string; down: boolean }): void {
    const button = this.buttons.find((b) => b.name === name);
    if (!button) return;
    if (down && button.group) for (const b of this.buttons) if (b.group === button.group) b.down = false;
    button.down = down;
    this.#draw();
  }

  setButtonEnabled({ name, enabled }: { name: string; enabled: boolean }): void {
    const button = this.buttons.find((b) => b.name === name);
    if (!button) return;
    button.enabled = enabled;
    this.#draw();
  }

  /** Act as if a button was clicked. */
  click({ name }: { name: string }): void {
    const index = this.buttons.findIndex((b) => b.name === name);
    const button = this.buttons[index];
    if (!button || button.kind === "separator" || button.enabled === false) return;
    if (button.kind === "check") this.setDown({ name, down: button.group ? true : !button.down });
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, name, index, down: !!button.down });
  }

  /** From the ui: a button was clicked. */
  uiEvent(e: UiEvent): void {
    if (e.data?.name) this.click({ name: e.data.name });
  }

  #draw(): void {
    this.#ui.attrs({ "data-orientation": this.orientation, "data-wrap": this.wrap ? "" : null, "aria-orientation": this.orientation });
    const nodes: UiNode[] = [];
    let category: string | undefined;
    for (const b of this.buttons) {
      if (b.category && b.category !== category) nodes.push({ tag: "h4", text: b.category });
      category = b.category ?? category;
      if (b.kind === "separator") {
        nodes.push({ tag: "hr", attrs: { role: "separator" } });
        continue;
      }
      const attrs: Record<string, string> = { type: "button", "data-name": b.name };
      if (b.hint || !this.showCaptions) attrs.title = b.hint ?? b.caption ?? b.name;
      if (b.kind === "check") attrs["aria-pressed"] = String(!!b.down);
      if (b.enabled === false) attrs.disabled = "";
      nodes.push({ tag: "button", attrs, children: [...iconNode(b.icon ?? ""), ...(this.showCaptions && b.caption ? [{ tag: "span", text: b.caption }] : [])] });
    }
    this.#ui.content(nodes);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default ButtonGroup;
