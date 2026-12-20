// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";
import { iconNode } from "../button/index.js";

/** One node of a tree (TTreeNode). */
export type TreeItem = { text: string; icon?: string; expanded?: boolean; children?: TreeItem[] };

/**
 * A tree of items that open and close (Delphi's TTreeView). A node is named by its path of indexes from
 * the top, such as "0/2/1". Clicking the arrow opens or closes a node; clicking the text selects it.
 * With multiSelect, Ctrl-click adds or removes a node and Shift-click selects the shown nodes between (as in
 * TTreeView's MultiSelect). With dragDrop, nodes can be dragged onto another node (inside it), onto the thin gap
 * above a node (before it), or onto the empty space below the tree (to the end); the tree only reports onDrop
 * and the owner rearranges the items.
 *
 * @tags ui, control, vcl, win32
 */
export class TreeView extends Component {
  items: TreeItem[] = [];
  /** Path of the selected node; "" means none. */
  selected = "";
  /** Sent when the selection changes: { sender, path, text, selection } (selection: every selected path). */
  onChange: Handler | null = null;
  /** Sent when a node opens or closes: { sender, path, text, expanded }. */
  onExpand: Handler | null = null;
  /** Sent on double-click: { sender, path, text }. */
  onDblClick: Handler | null = null;
  /** Ctrl- and Shift-click select several nodes. */
  multiSelect = false;
  /** Paths of every selected node (the focused one is selected). */
  selection: string[] = [];
  /** Nodes can be dragged and dropped. */
  dragDrop = false;
  /** Sent when a node is dropped: { sender, path, paths (all selected nodes dragged), target ("" for the end), position: "inside" | "before" | "end" }. */
  onDrop: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("ul", { class: "pc-tree", role: "tree" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-path]" });
    // No selector: the first click redraws the nodes, so a browser may send the double-click to the tree.
    this.#ui.listen("dblclick", this.#me(), "uiEvent");
    if (this.dragDrop) {
      this.#ui.listen("dragstart", this.#me(), "uiEvent", { selector: "[data-path]" });
      this.#ui.listen("dragover", this.#me(), "uiEvent", { prevent: true });
      this.#ui.listen("drop", this.#me(), "uiEvent", { selector: "[data-path], [data-end]", prevent: true });
    }
  }

  setItems({ items }: { items: TreeItem[] }): void {
    this.items = structuredClone(items);
    if (!this.#node(this.selected)) this.selected = "";
    this.selection = this.selection.filter((p) => this.#node(p));
    this.#draw();
  }

  /** Select several nodes at once (the first is focused); [] selects none. */
  setSelection({ paths }: { paths: string[] }): void {
    this.selection = paths.filter((p) => this.#node(p));
    this.selected = this.selection[0] ?? "";
    this.#draw();
  }

  /** Add a node under parent ("" for the top level). */
  add({ parent = "", item }: { parent?: string; item: TreeItem }): void {
    const list = parent ? this.#node(parent) && ((this.#node(parent) as TreeItem).children ??= []) : this.items;
    if (!list) return;
    list.push(structuredClone(item));
    this.#draw();
  }

  /** Remove the node at path, with its children. */
  remove({ path }: { path: string }): void {
    const parts = path.split("/").map(Number);
    const index = parts.pop() as number;
    const list = parts.length > 0 ? this.#node(parts.join("/"))?.children : this.items;
    if (!list || index >= list.length) return;
    list.splice(index, 1);
    if (this.selected === path || this.selected.startsWith(`${path}/`)) this.selected = "";
    this.selection = this.selection.filter((p) => p !== path && !p.startsWith(`${path}/`));
    this.#draw();
  }

  select({ path }: { path: string }): void {
    if (path && !this.#node(path)) return;
    this.selected = path;
    this.selection = path ? [path] : [];
    this.#draw();
  }

  expand({ path, expanded = true }: { path: string; expanded?: boolean }): void {
    const node = this.#node(path);
    if (!node) return;
    node.expanded = expanded;
    this.#draw();
  }

  collapse({ path }: { path: string }): void {
    this.expand({ path, expanded: false });
  }

  fullExpand(): void {
    this.#walk(this.items, (n) => (n.expanded = true));
    this.#draw();
  }

  fullCollapse(): void {
    this.#walk(this.items, (n) => (n.expanded = false));
    this.#draw();
  }

  /**
   * Answer the selected node.
   * @replies path: string - Its path ("" for none).
   * @replies text: string - Its text.
   * @replies selection: string[] - Every selected path.
   */
  getSelected({ reply }: { reply?: Reply }): void {
    this.reply(reply, { path: this.selected, text: this.#node(this.selected)?.text ?? "", selection: [...this.selection] });
  }

  /** From the ui: clicks on arrows and node texts. */
  uiEvent(e: UiEvent): void {
    if (e.event === "dragstart") {
      this.#dragging = e.data?.path ?? "";
      return;
    }
    if (e.event === "dragover") return;
    if (e.event === "drop") return this.#drop(e);
    const path = e.event === "dblclick" && e.data?.path === undefined ? this.selected : (e.data?.path ?? "");
    const node = this.#node(path);
    if (!node) return;
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    if (e.event === "dblclick") return fire(send, this.onDblClick, "onDblClick", { sender: this.thingId, path, text: node.text });
    if (e.data?.toggle !== undefined) {
      this.expand({ path, expanded: !node.expanded });
      return fire(send, this.onExpand, "onExpand", { sender: this.thingId, path, text: node.text, expanded: !!node.expanded });
    }
    if (this.multiSelect && (e.ctrl || e.shift)) {
      if (e.ctrl) this.selection = this.selection.includes(path) ? this.selection.filter((p) => p !== path) : [...this.selection, path];
      else {
        const shown = this.#shown();
        const [a, b] = [shown.indexOf(this.selected || path), shown.indexOf(path)].sort((x, y) => x - y) as [number, number];
        this.selection = shown.slice(Math.max(0, a), b + 1);
      }
      this.selected = this.selection.includes(path) ? path : (this.selection[0] ?? "");
      this.#draw();
      return fire(send, this.onChange, "onChange", { sender: this.thingId, path: this.selected, text: this.#node(this.selected)?.text ?? "", selection: [...this.selection] });
    }
    if (this.selected === path && this.selection.length <= 1) return;
    this.select({ path });
    fire(send, this.onChange, "onChange", { sender: this.thingId, path, text: node.text, selection: [...this.selection] });
  }

  #dragging = "";

  #drop(e: UiEvent): void {
    const path = this.#dragging;
    this.#dragging = "";
    if (!path || !this.#node(path)) return;
    const target = e.data?.path ?? "";
    const position = !target ? "end" : e.data?.gap !== undefined ? "before" : "inside";
    if (target && (target === path || target.startsWith(`${path}/`))) return;
    const paths = this.selection.includes(path) ? [...this.selection] : [path];
    fire((to, a, p) => this.send(to, a, p), this.onDrop, "onDrop", { sender: this.thingId, path, paths, target, position });
  }

  /** Paths of the nodes shown (inside expanded parents), top to bottom. */
  #shown(): string[] {
    const out: string[] = [];
    const walk = (list: TreeItem[], prefix: string) =>
      list.forEach((n, i) => {
        const p = prefix ? `${prefix}/${i}` : String(i);
        out.push(p);
        if (n.expanded && n.children) walk(n.children, p);
      });
    walk(this.items, "");
    return out;
  }

  #node(path: string): TreeItem | undefined {
    if (!path) return undefined;
    let list: TreeItem[] | undefined = this.items;
    let node: TreeItem | undefined;
    for (const part of path.split("/")) {
      node = list?.[Number(part)];
      if (!node) return undefined;
      list = node.children;
    }
    return node;
  }

  #walk(list: TreeItem[], fn: (n: TreeItem) => void): void {
    for (const n of list) {
      fn(n);
      if (n.children) this.#walk(n.children, fn);
    }
  }

  #draw(): void {
    const render = (list: TreeItem[], prefix: string): UiNode[] =>
      list.map((n, i): UiNode => {
        const path = prefix ? `${prefix}/${i}` : String(i);
        const parent = (n.children?.length ?? 0) > 0;
        return {
          tag: "li",
          attrs: parent ? { role: "treeitem", "aria-expanded": String(!!n.expanded) } : { role: "treeitem" },
          children: [
            ...(this.dragDrop ? [{ tag: "div", attrs: { "data-path": path, "data-gap": "", class: "pc-tree-gap", style: "height:4px;margin:-2px 0" } }] : []),
            {
              tag: "div",
              children: [
                { tag: "span", attrs: { "data-path": path, "data-toggle": "" }, text: parent ? (n.expanded ? "▾" : "▸") : "" },
                { tag: "span", attrs: { "data-path": path, "aria-selected": String(path === this.selected || this.selection.includes(path)), ...(this.dragDrop ? { draggable: "true" } : {}) }, children: [...iconNode(n.icon ?? ""), { tag: "#text", text: n.text }] },
              ],
            },
            ...(parent && n.expanded ? [{ tag: "ul", attrs: { role: "group" }, children: render(n.children ?? [], path) }] : []),
          ],
        };
      });
    const end: UiNode[] = this.dragDrop ? [{ tag: "li", attrs: { "data-end": "", role: "none", style: "min-height:24px;list-style:none" } }] : [];
    this.#ui.content([...render(this.items, ""), ...end]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default TreeView;
