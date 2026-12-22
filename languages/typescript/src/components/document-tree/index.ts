// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";

/** A node as stored and as sent in snapshots: children are nested nodes. */
export type TreeNode = { id: string; type: string; props: Record<string, unknown>; children: TreeNode[] };

/** A node to insert: id and children are optional. */
export type NewNode = { id?: string; type: string; props?: Record<string, unknown>; children?: NewNode[] };

export type TreeOp =
  | { op: "insert"; parent: string; index?: number; node: NewNode }
  | { op: "remove"; id: string }
  | { op: "move"; id: string; parent: string; index?: number }
  | { op: "update"; id: string; props: Record<string, unknown> };

type Flat = { id: string; type: string; props: Record<string, unknown>; children: string[]; parent: string | null };
type State = { root: string; nodes: Record<string, Flat>; next: number };
/** A tree state in the history, with the selection to show when it comes back. */
type Step = { state: State; selection: unknown };

const clone = <T>(value: T): T => structuredClone(value);

/**
 * An editable tree of typed nodes with properties (a document, a page, a scene graph).
 * Changes are applied as a list of operations that succeed or fail together and form one undo step.
 * Listeners hear onChanged({ tree, canUndo, canRedo, selection }) after every change.
 * A step can carry the editor's selection from before and after it, so undo and redo put the caret back where it was.
 *
 * @tags document, editor, undo
 */
export class DocumentTree extends Component {
  /** The starting tree. */
  root: NewNode = { id: "root", type: "root" };
  /** How many undo steps are kept. */
  historyLimit = 100;
  /** Who hears onChanged({ tree, canUndo, canRedo, selection }). */
  listeners: Address[] = [];

  #state: State = { root: "root", nodes: {}, next: 1 };
  #undo: Step[] = [];
  #redo: Step[] = [];
  #selection: unknown = undefined;

  start(): void {
    this.#state = this.#build(this.root);
    this.#notify();
  }

  /**
   * Apply operations as one step. Answers { ids } (ids of inserted nodes, in order) or { error }; nothing changes on error.
   * selection is kept with the step: before comes back on undo, after now and on redo (an editor's caret, any shape).
   * @replies ids: string[] - Ids of the inserted nodes, in order.
   * @replies error: string - Why nothing changed.
   */
  apply({ ops, selection, reply }: { ops: TreeOp[]; selection?: { before?: unknown; after?: unknown }; reply?: Reply }): void {
    const draft = clone(this.#state);
    const ids: string[] = [];
    try {
      for (const op of ops) this.#applyOne(draft, op, ids);
    } catch (error) {
      return this.reply(reply, { error: error instanceof Error ? error.message : String(error) });
    }
    if (ops.length > 0) {
      if (this.historyLimit > 0) {
        this.#undo.push({ state: this.#state, selection: selection ? clone(selection.before) : this.#selection });
        while (this.#undo.length > this.historyLimit) this.#undo.shift();
      }
      this.#redo = [];
      this.#state = draft;
      this.#selection = selection ? clone(selection.after) : undefined;
      this.#notify();
    }
    this.reply(reply, { ids });
  }

  /** Answer { node } with a snapshot of a subtree (the whole tree by default), or { error }. */
  get({ id, reply }: { id?: string; reply?: Reply }): void {
    const target = id ?? this.#state.root;
    if (!this.#state.nodes[target]) return this.reply(reply, { error: `No node "${target}".` });
    this.reply(reply, { node: this.#snapshot(this.#state, target) });
  }

  /** Replace the whole tree (for example, an opened file). Clears the undo history. */
  load({ tree, reply }: { tree: NewNode; reply?: Reply }): void {
    try {
      this.#state = this.#build(tree);
    } catch (error) {
      return this.reply(reply, { error: error instanceof Error ? error.message : String(error) });
    }
    this.#undo = [];
    this.#redo = [];
    this.#selection = undefined;
    this.#notify();
    this.reply(reply, { loaded: true });
  }

  /** Go back one step. Listeners get the selection from before that step. */
  undo(): void {
    const previous = this.#undo.pop();
    if (!previous) return;
    this.#redo.push({ state: this.#state, selection: this.#selection });
    this.#state = previous.state;
    this.#selection = previous.selection;
    this.#notify();
  }

  /** Go forward one step. Listeners get the selection from after that step. */
  redo(): void {
    const next = this.#redo.pop();
    if (!next) return;
    this.#undo.push({ state: this.#state, selection: this.#selection });
    this.#state = next.state;
    this.#selection = next.selection;
    this.#notify();
  }

  #build(tree: NewNode): State {
    const state: State = { root: "", nodes: {}, next: 1 };
    state.root = this.#add(state, tree, null);
    return state;
  }

  #add(state: State, node: NewNode, parent: string | null): string {
    if (!node || typeof node.type !== "string" || node.type === "") throw new Error("Every node needs a type.");
    let id = node.id;
    if (id === undefined) {
      do id = `n${state.next++}`;
      while (state.nodes[id]);
    }
    if (typeof id !== "string" || id === "") throw new Error("Node ids must be non-empty strings.");
    if (state.nodes[id]) throw new Error(`A node "${id}" already exists.`);
    state.nodes[id] = { id, type: node.type, props: clone(node.props ?? {}), children: [], parent };
    for (const child of node.children ?? []) (state.nodes[id] as Flat).children.push(this.#add(state, child, id));
    return id;
  }

  #node(state: State, id: string): Flat {
    const node = state.nodes[id];
    if (!node) throw new Error(`No node "${id}".`);
    return node;
  }

  #applyOne(state: State, op: TreeOp, ids: string[]): void {
    switch (op?.op) {
      case "insert": {
        const parent = this.#node(state, op.parent);
        const id = this.#add(state, op.node, parent.id);
        parent.children.splice(this.#index(op.index, parent.children.length), 0, id);
        ids.push(id);
        return;
      }
      case "remove": {
        const node = this.#node(state, op.id);
        if (node.parent === null) throw new Error("The root cannot be removed.");
        const siblings = this.#node(state, node.parent).children;
        siblings.splice(siblings.indexOf(node.id), 1);
        const drop = (id: string) => {
          const n = state.nodes[id] as Flat;
          n.children.forEach(drop);
          delete state.nodes[id];
        };
        drop(node.id);
        return;
      }
      case "move": {
        const node = this.#node(state, op.id);
        const parent = this.#node(state, op.parent);
        if (node.parent === null) throw new Error("The root cannot be moved.");
        for (let p: string | null = parent.id; p !== null; p = (state.nodes[p] as Flat).parent) {
          if (p === node.id) throw new Error("A node cannot move inside itself.");
        }
        const from = this.#node(state, node.parent).children;
        from.splice(from.indexOf(node.id), 1);
        parent.children.splice(this.#index(op.index, parent.children.length), 0, node.id);
        node.parent = parent.id;
        return;
      }
      case "update": {
        const node = this.#node(state, op.id);
        node.props = { ...node.props, ...clone(op.props) };
        return;
      }
      default:
        throw new Error(`Unknown operation ${JSON.stringify((op as { op?: unknown })?.op)}.`);
    }
  }

  #index(index: number | undefined, length: number): number {
    if (index === undefined) return length;
    if (!Number.isInteger(index)) throw new Error("index must be an integer.");
    return Math.max(0, Math.min(length, index));
  }

  #snapshot(state: State, id: string): TreeNode {
    const node = state.nodes[id] as Flat;
    return { id: node.id, type: node.type, props: clone(node.props), children: node.children.map((c) => this.#snapshot(state, c)) };
  }

  #notify(): void {
    const tree = this.#snapshot(this.#state, this.#state.root);
    for (const listener of this.listeners) {
      this.send(listener, "onChanged", { tree, canUndo: this.#undo.length > 0, canRedo: this.#redo.length > 0, ...(this.#selection === undefined ? {} : { selection: clone(this.#selection) }) });
    }
  }
}

export default DocumentTree;
