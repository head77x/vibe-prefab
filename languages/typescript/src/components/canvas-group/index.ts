// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { uiClient } from "../../interfaces/ui.js";

/**
 * Fades and locks a control and everything inside it at once (Unity's CanvasGroup). alpha multiplies with the
 * groups around it, as nested opacity does; interactable off makes the whole subtree inert (no clicks, no
 * focus); blocksRaycasts off lets pointer events pass through to what is behind (drag ghosts, overlays).
 * fade animates alpha. Put it on a control Thing; it styles that Thing's element.
 *
 * @tags ui, unity
 */
export class CanvasGroup extends Component {
  /** 0 (invisible) to 1. */
  alpha = 1;
  /** Children take input and focus. */
  interactable = true;
  /** Pointer events land on it (off: they pass through to what is behind). */
  blocksRaycasts = true;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #fade: { from: number; to: number; duration: number; time: number } | null = null;

  start(): void {
    this.#apply();
  }

  update(dt: number): void {
    const f = this.#fade;
    if (!f) return;
    f.time = Math.min(f.duration, f.time + dt);
    this.alpha = f.from + (f.to - f.from) * (f.duration > 0 ? f.time / f.duration : 1);
    if (f.time >= f.duration) this.#fade = null;
    this.#style();
  }

  /** Change any of alpha, interactable, blocksRaycasts (stops a running fade when alpha is given). */
  setProps(props: { alpha?: number; interactable?: boolean; blocksRaycasts?: boolean }): void {
    if (props.alpha !== undefined) {
      this.#fade = null;
      this.alpha = Math.max(0, Math.min(1, props.alpha));
    }
    if (props.interactable !== undefined) this.interactable = props.interactable;
    if (props.blocksRaycasts !== undefined) this.blocksRaycasts = props.blocksRaycasts;
    this.#apply();
  }

  /** Animate alpha to a value over some seconds (0: at once). */
  fade({ to, duration = 0.25 }: { to: number; duration?: number }): void {
    this.#fade = { from: this.alpha, to: Math.max(0, Math.min(1, to)), duration: Math.max(0, duration), time: 0 };
    if (duration <= 0) this.update(0);
  }

  /**
   * Answer the group's state.
   * @replies alpha: number - Current alpha.
   * @replies interactable: boolean - Takes input.
   * @replies blocksRaycasts: boolean - Catches pointer events.
   * @replies fading: boolean - A fade is running.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { alpha: this.alpha, interactable: this.interactable, blocksRaycasts: this.blocksRaycasts, fading: this.#fade !== null });
  }

  #apply(): void {
    this.#ui.attrs({ inert: this.interactable ? null : "", "aria-disabled": this.interactable ? null : "true" });
    this.#style();
  }

  #style(): void {
    // A filter, not the opacity property, so it multiplies with the control's own opacity and with enclosing groups.
    this.#ui.style({ filter: this.alpha < 1 ? `opacity(${Math.round(this.alpha * 1000) / 1000})` : null, "pointer-events": this.blocksRaycasts ? null : "none" });
  }
}

export default CanvasGroup;
