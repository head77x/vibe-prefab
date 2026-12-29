// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A user or entity picture: the image when src is set, otherwise initials from the name, with an optional
 * presence dot (online, busy, away, offline).
 *
 * @tags ui, control, avatar, collaboration
 */
export class Avatar extends Component {
  /** Image URL. Empty shows initials. */
  src = "";
  /** Name used for initials and the accessible label. */
  name = "";
  /** Width and height in pixels. */
  size = 40;
  /** online, busy, away, offline, or "" for no indicator. */
  presence: "" | "online" | "busy" | "away" | "offline" = "";
  /** Sent when the avatar is clicked: { sender }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-avatar", role: "img" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent");
  }

  /** Change any of src, name, size, and presence. */
  setProps(props: { src?: string; name?: string; size?: number; presence?: Avatar["presence"] }): void {
    for (const [key, value] of Object.entries(props)) if (value !== undefined) Object.assign(this, { [key]: value });
    this.#draw();
  }

  /** From the ui: the avatar was clicked. */
  uiEvent(_event: UiEvent): void {
    fire((to, action, payload) => this.send(to, action, payload), this.onClick, "onClick", { sender: this.thingId });
  }

  #draw(): void {
    const initials = this.name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("");
    this.#ui.attrs({ "aria-label": this.name || "Avatar", "data-presence": this.presence || null });
    this.#ui.style({ width: `${this.size}px`, height: `${this.size}px` });
    this.#ui.content([
      this.src ? { tag: "img", attrs: { src: this.src, alt: this.name } } : { tag: "span", attrs: { class: "pc-avatar-initials" }, text: initials || "?" },
      ...(this.presence ? [{ tag: "span", attrs: { class: "pc-avatar-presence", "data-presence": this.presence, "aria-label": this.presence } }] : []),
    ]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Avatar;
