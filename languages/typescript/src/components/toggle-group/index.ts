// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/**
 * Makes check boxes act as one choice (Unity's ToggleGroup): turning one on turns the others off, and unless
 * allowSwitchOff is set the one that is on cannot be turned off by clicking it. Point each check box's onClick
 * at this component's onToggle; list their Thing ids in toggles.
 *
 * @tags ui, unity
 */
export class ToggleGroup extends Component {
  /** Thing ids of the check boxes in the group. */
  toggles: string[] = [];
  /** Component key of the check box on those Things. */
  toggleComponent = "check-box";
  /** The one that is on ("" for none). */
  active = "";
  /** The person may turn the active one off, leaving none on. */
  allowSwitchOff = false;
  /** Sent when the active toggle changes: { sender, active }. */
  onValueChanged: Handler | null = null;

  start(): void {
    this.#show();
  }

  /** From a check box: it was clicked to { checked }. */
  onToggle({ sender, checked }: { sender: string; checked: boolean }): void {
    if (!this.toggles.includes(sender)) return;
    if (checked) this.#set(sender);
    else if (sender === this.active) {
      if (this.allowSwitchOff) this.#set("");
      else this.#check(sender, true);
    }
  }

  /** Turn one toggle on (and the others off), without the person clicking. */
  setActive({ toggle }: { toggle: string }): void {
    if (this.toggles.includes(toggle)) this.#set(toggle);
  }

  /** Turn every toggle off (SetAllTogglesOff), even without allowSwitchOff. */
  setAllTogglesOff(): void {
    this.#set("");
  }

  /**
   * Answer which toggle is on.
   * @replies active: string - The Thing id of the toggle that is on ("" for none).
   */
  getActive({ reply }: { reply?: Reply }): void {
    this.reply(reply, { active: this.active });
  }

  #set(toggle: string): void {
    const changed = toggle !== this.active;
    this.active = toggle;
    this.#show();
    if (changed) fire((to, a, p) => this.send(to, a, p), this.onValueChanged, "onValueChanged", { sender: this.thingId, active: toggle });
  }

  #show(): void {
    for (const t of this.toggles) this.#check(t, t === this.active);
  }

  #check(thing: string, checked: boolean): void {
    this.send({ thing, component: this.toggleComponent }, "setChecked", { checked });
  }
}

export default ToggleGroup;
