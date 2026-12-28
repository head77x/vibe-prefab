// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

export type KanbanCard = { id: string; title: string; tags?: string[]; assignee?: string; due?: string; meta?: Record<string, string> };
export type KanbanColumn = { id: string; title: string; cards: KanbanCard[] };

/**
 * A board of columns and cards. Cards show a title, tags, assignee, and due date. addCard, moveCard, and
 * reorder change the board; clicking a card selects it.
 *
 * @tags ui, control, kanban, collaboration
 */
export class KanbanBoard extends Component {
  columns: KanbanColumn[] = [];
  /** The selected card id, or "". */
  selected = "";
  /** Sent when a card is selected: { sender, card, column }. */
  onSelect: Handler | null = null;
  /** Sent when a card is added: { sender, card, column }. */
  onAdd: Handler | null = null;
  /** Sent when a card moves or is reordered: { sender, card, from, to, index }. */
  onMove: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-kanban", role: "list" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-card], [data-add]" });
  }

  /** Replace every column. */
  setColumns({ columns }: { columns: KanbanColumn[] }): void {
    this.columns = columns.map((column) => ({ ...column, cards: column.cards.map((card) => ({ ...card })) }));
    this.#draw();
  }

  /** Add a column at the end. */
  addColumn({ id, title }: { id: string; title: string }): void {
    if (this.columns.some((column) => column.id === id)) return;
    this.columns = [...this.columns, { id, title, cards: [] }];
    this.#draw();
  }

  /** Add a card to a column. */
  addCard({ column, card, index }: { column: string; card: KanbanCard; index?: number }): void {
    const target = this.columns.find((item) => item.id === column);
    if (!target || this.#card(card.id)) return;
    const cards = [...target.cards];
    cards.splice(index ?? cards.length, 0, { ...card });
    this.#replace(column, cards);
    fire((to, action, payload) => this.send(to, action, payload), this.onAdd, "onAdd", { sender: this.thingId, card: card.id, column });
  }

  /** Move a card to a column, optionally at an index. */
  moveCard({ card, column, index }: { card: string; column: string; index?: number }): void {
    const found = this.#card(card);
    const target = this.columns.find((item) => item.id === column);
    if (!found || !target) return;
    const from = found.column.id;
    const source = found.column.cards.filter((item) => item.id !== card);
    const cards = from === column ? source : [...target.cards];
    const at = Math.max(0, Math.min(index ?? cards.length, cards.length));
    cards.splice(at, 0, found.card);
    this.columns = this.columns.map((item) => {
      if (item.id === from && from !== column) return { ...item, cards: source };
      if (item.id === column) return { ...item, cards };
      return item;
    });
    this.#draw();
    fire((to, action, payload) => this.send(to, action, payload), this.onMove, "onMove", { sender: this.thingId, card, from, to: column, index: at });
  }

  /** Move a card within its column. */
  reorder({ card, index }: { card: string; index: number }): void {
    const found = this.#card(card);
    if (!found) return;
    this.moveCard({ card, column: found.column.id, index });
  }

  /** Select a card, or clear the selection with "". */
  select({ card }: { card: string }): void {
    this.selected = card && this.#card(card) ? card : "";
    this.#draw();
    if (this.selected) {
      const found = this.#card(this.selected);
      fire((to, action, payload) => this.send(to, action, payload), this.onSelect, "onSelect", { sender: this.thingId, card: this.selected, column: found?.column.id ?? "" });
    }
  }

  /** From the ui: a card or a column's add button. */
  uiEvent(event: UiEvent): void {
    if (event.data?.card) this.select({ card: event.data.card });
  }

  #replace(column: string, cards: KanbanCard[]): void {
    this.columns = this.columns.map((item) => (item.id === column ? { ...item, cards } : item));
    this.#draw();
  }

  #card(id: string): { card: KanbanCard; column: KanbanColumn } | undefined {
    for (const column of this.columns) {
      const card = column.cards.find((item) => item.id === id);
      if (card) return { card, column };
    }
    return undefined;
  }

  #draw(): void {
    const nodes: UiNode[] = this.columns.map((column) => ({
      tag: "section",
      attrs: { class: "pc-kanban-column", "data-column": column.id },
      children: [
        { tag: "h3", text: column.title },
        {
          tag: "ul",
          children: column.cards.map((card) => {
            const children: UiNode[] = [{ tag: "strong", text: card.title }];
            if (card.tags?.length) children.push({ tag: "span", attrs: { class: "pc-kanban-tags" }, text: card.tags.join(", ") });
            if (card.assignee) children.push({ tag: "span", attrs: { class: "pc-kanban-assignee" }, text: card.assignee });
            if (card.due) children.push({ tag: "time", attrs: { datetime: card.due }, text: card.due });
            return { tag: "li", attrs: { "data-card": card.id, "aria-selected": String(card.id === this.selected) }, children };
          }),
        },
      ],
    }));
    this.#ui.content(nodes);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default KanbanBoard;
