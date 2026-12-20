// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, ROOT, type UiEvent } from "../../interfaces/ui.js";
import { matchesShortcut } from "../menu/index.js";

/**
 * One action (TAction). Its handler runs on execute (or the list's onExecute when it has none). Controls
 * are Thing ids of the controls linked to it (TControl.Action): their control component follows the
 * action's enabled, visible, and hint.
 */
export type ActionItem = { name: string; caption?: string; shortcut?: string; hint?: string; enabled?: boolean; visible?: boolean; checked?: boolean; handler?: Handler; controls?: string[] };

/**
 * Named commands shared by buttons, menus, and keys (Delphi's TActionList and TActionManager). Point a
 * button's onClick, a button group's onClick, or a menu's onClick at execute; the action name comes in the
 * payload (or from the handler's payload, such as { name: "save" }). Disabled actions do not run. Shortcuts
 * work anywhere on the page.
 *
 * @tags system, vcl, standard
 */
export class ActionList extends Component {
  actions: ActionItem[] = [];
  /** Runs actions that have no handler of their own: { sender, name, checked }. */
  onExecute: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  start(): void {
    if (this.actions.some((a) => a.shortcut)) this.send(this.ui, "listen", { id: ROOT, event: "keydown", to: this.#me(), action: "uiEvent" });
    for (const action of this.actions) this.#sync(action);
  }

  /** Run an action by name (Execute). */
  execute({ name }: { name: string }): void {
    const action = this.actions.find((a) => a.name === name);
    if (!action || action.enabled === false) return;
    fire((to, a, p) => this.send(to, a, p), action.handler ?? this.onExecute, "onExecute", { sender: this.thingId, name, checked: !!action.checked });
  }

  setActionEnabled({ name, enabled }: { name: string; enabled: boolean }): void {
    this.#change(name, { enabled });
  }

  setActionVisible({ name, visible }: { name: string; visible: boolean }): void {
    this.#change(name, { visible });
  }

  setActionChecked({ name, checked }: { name: string; checked: boolean }): void {
    this.#change(name, { checked });
  }

  setActionHint({ name, hint }: { name: string; hint: string }): void {
    this.#change(name, { hint });
  }

  /**
   * Answer one action's state.
   * @replies action: ActionItem - The action (without its handler), or none.
   */
  getAction({ name, reply }: { name: string; reply?: Reply }): void {
    const action = this.actions.find((a) => a.name === name);
    if (!action) return this.reply(reply, { error: `no action "${name}"` });
    const { handler: _, ...rest } = action;
    this.reply(reply, { action: structuredClone(rest) });
  }

  /** From the ui: a key pressed anywhere. */
  uiEvent(e: UiEvent): void {
    const action = this.actions.find((a) => a.shortcut && matchesShortcut(a.shortcut, e));
    if (action) this.execute({ name: action.name });
  }

  #change(name: string, change: Partial<ActionItem>): void {
    const action = this.actions.find((a) => a.name === name);
    if (!action) return;
    Object.assign(action, change);
    this.#sync(action, change);
  }

  #sync(action: ActionItem, change: Partial<ActionItem> = action): void {
    for (const id of action.controls ?? []) {
      const control = { thing: id, component: "control" };
      if (change.enabled !== undefined) this.send(control, "setEnabled", { enabled: change.enabled });
      if (change.visible !== undefined) this.send(control, "setVisible", { visible: change.visible });
      if (change.hint !== undefined) this.send(control, "setHint", { hint: change.hint });
    }
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default ActionList;
