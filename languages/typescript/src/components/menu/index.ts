// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, matchesShortcut, ROOT, shortcutInField, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

/** One menu item (TMenuItem). An item with items opens a submenu; caption "-" is a separator line. */
export type MenuItem = { name?: string; caption: string; shortcut?: string; enabled?: boolean; checked?: boolean; items?: MenuItem[] };

export { matchesShortcut, shortcutInField };

/**
 * Menus (Delphi's TMainMenu, a bar along the top of a form, and TPopupMenu with kind "popup", a context
 * menu shown by popup at a point). Submenus open on hover. Shortcuts work anywhere on the page, except that
 * while the person types in a text field only Ctrl / Alt shortcuts other than the text-editing ones run. OnClick
 * names the item (its name, or its caption), so one handler serves the whole menu.
 *
 * A main menu goes on a Thing with a control (usually aligned "top"). A popup menu needs no control: it
 * places itself.
 *
 * @tags ui, control, vcl, standard
 */
export class Menu extends Component {
  items: MenuItem[] = [];
  kind: "main" | "popup" = "main";
  /** Sent when an item is picked: { sender, name, caption, checked }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #open = false;
  #pressedInside = false;

  start(): void {
    this.#ui.mount("ul", { class: "pc-menu", role: this.kind === "main" ? "menubar" : "menu", "data-kind": this.kind });
    if (this.kind === "popup") this.#place(0, 0, false);
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-path]" });
    // The page's own use of the shortcuts (Ctrl+Z undoing the last text typed, Ctrl+D bookmarking) is stopped outside text fields.
    const shortcuts = this.#all().flatMap((i) => (i.shortcut ? [i.shortcut] : []));
    this.#ui.listen("keydown", this.#me(), "uiEvent", { on: ROOT, ...(shortcuts.length ? { preventKeys: shortcuts } : {}) });
    if (this.kind === "popup") {
      // A press anywhere closes the popup, unless it was inside the menu (its own listener hears it first).
      // Closing on press, not click, so the click that opened the popup does not close it again.
      this.#ui.listen("pointerdown", this.#me(), "uiEvent");
      this.#ui.listen("pointerdown", this.#me(), "uiEvent", { on: ROOT });
    }
  }

  setItems({ items }: { items: MenuItem[] }): void {
    this.items = structuredClone(items);
    this.#draw();
  }

  /** Show a popup menu at a point of the page (Popup(X, Y)). */
  popup({ x, y }: { x: number; y: number }): void {
    this.#place(x, y, true);
  }

  /** Hide a popup menu. */
  closeMenu(): void {
    if (this.kind === "popup") this.#place(0, 0, false);
  }

  setChecked({ name, checked }: { name: string; checked: boolean }): void {
    const item = this.#find(name);
    if (!item) return;
    item.checked = checked;
    this.#draw();
  }

  setItemEnabled({ name, enabled }: { name: string; enabled: boolean }): void {
    const item = this.#find(name);
    if (!item) return;
    item.enabled = enabled;
    this.#draw();
  }

  /** Act as if an item was picked. */
  click({ name }: { name: string }): void {
    const item = this.#find(name);
    if (!item || item.enabled === false || item.items?.length) return;
    this.closeMenu();
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId, name: item.name ?? item.caption, caption: item.caption, checked: !!item.checked });
  }

  /** From the ui: item clicks, shortcut keys, and presses elsewhere (which close a popup). */
  uiEvent(e: UiEvent): void {
    if (e.event === "keydown") {
      const item = this.#all().find((i) => i.shortcut && matchesShortcut(i.shortcut, e) && (!e.editable || shortcutInField(i.shortcut)));
      if (item) this.click({ name: item.name ?? item.caption });
      else if (e.key === "Escape") this.closeMenu();
      return;
    }
    if (e.event === "pointerdown") {
      if (e.id !== ROOT) this.#pressedInside = true;
      else if (this.#pressedInside) this.#pressedInside = false;
      else if (this.#open) this.closeMenu();
      return;
    }
    const item = this.#at(e.data?.path ?? "");
    if (item) this.click({ name: item.name ?? item.caption });
  }

  #place(x: number, y: number, visible: boolean): void {
    this.#open = visible;
    this.send(this.ui, "layout", { id: this.thingId, align: "none", left: x, top: y, width: 200, height: 0, visible });
  }

  #all(list = this.items): MenuItem[] {
    return list.flatMap((i) => [i, ...this.#all(i.items ?? [])]);
  }

  #find(name: string): MenuItem | undefined {
    return this.#all().find((i) => (i.name ?? i.caption) === name);
  }

  #at(path: string): MenuItem | undefined {
    let list: MenuItem[] | undefined = this.items;
    let item: MenuItem | undefined;
    for (const part of path.split("/")) {
      item = list?.[Number(part)];
      list = item?.items;
    }
    return path ? item : undefined;
  }

  #draw(): void {
    const render = (list: MenuItem[], prefix: string): UiNode[] =>
      list.map((item, i): UiNode => {
        const path = prefix ? `${prefix}/${i}` : String(i);
        if (item.caption === "-") return { tag: "li", attrs: { role: "separator", "data-separator": "" } };
        const attrs: Record<string, string> = { role: item.checked !== undefined ? "menuitemcheckbox" : "menuitem", "data-path": path };
        if (item.checked !== undefined) attrs["aria-checked"] = String(item.checked);
        if (item.enabled === false) attrs["aria-disabled"] = "true";
        if (item.items?.length) attrs["aria-haspopup"] = "true";
        const label = `${item.checked ? "✓ " : ""}${item.caption}`;
        return {
          tag: "li",
          children: [
            { tag: "div", attrs, children: [{ tag: "span", text: label }, ...(item.shortcut ? [{ tag: "kbd", text: item.shortcut }] : []), ...(item.items?.length && (prefix || this.kind === "popup") ? [{ tag: "span", text: "▸" }] : [])] },
            ...(item.items?.length ? [{ tag: "ul", attrs: { role: "menu" }, children: render(item.items, path) }] : []),
          ],
        };
      });
    this.#ui.content(render(this.items, ""));
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Menu;
