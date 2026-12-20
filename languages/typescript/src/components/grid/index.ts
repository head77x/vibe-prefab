// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

/**
 * A table of text cells (Delphi's TStringGrid; TListView in report style with rowSelect and sortable;
 * TValueListEditor with two editable columns; THeaderControl as the header row). Double-clicking a cell of
 * an editable grid edits it; Enter or leaving the cell keeps the change, Escape drops it.
 *
 * @tags ui, control, vcl, additional, win32
 */
export class Grid extends Component {
  /** Column titles (the fixed header row). */
  columns: string[] = [];
  /** Column widths in pixels; missing ones size to their content. */
  widths: number[] = [];
  /** Cells by row, then column (Cells[col, row] in Delphi). */
  rows: string[][] = [];
  /** Show the header row (FixedRows = 1). */
  header = true;
  /** Cells can be edited (goEditing). */
  editable = false;
  /** Selecting a cell highlights its whole row (RowSelect). */
  rowSelect = false;
  /** Clicking a header sorts by that column (TListView with SortType). */
  sortable = false;
  selectedRow = -1;
  selectedCol = -1;
  /** Sent when the person selects a cell: { sender, row, col, value }. */
  onSelectCell: Handler | null = null;
  /** Sent on double-click: { sender, row, col, value }. */
  onDblClick: Handler | null = null;
  /** Sent after a cell was edited: { sender, row, col, value } (OnSetEditText). */
  onSetEditText: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  #editing: { row: number; col: number } | null = null;
  #sort: { col: number; descending: boolean } | null = null;

  start(): void {
    this.#ui.mount("div", { class: "pc-grid", role: "grid", tabindex: "0" });
    this.#draw();
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-row]" });
    // No selector: the first click redraws the cells, so a browser may send the double-click to the table.
    this.#ui.listen("dblclick", this.#me(), "uiEvent");
    this.#ui.listen("keydown", this.#me(), "uiEvent");
    this.#ui.listen("change", this.#me(), "uiEvent", { selector: "input" });
  }

  setColumns({ columns, widths = this.widths }: { columns: string[]; widths?: number[] }): void {
    this.columns = [...columns];
    this.widths = [...widths];
    this.#draw();
  }

  setRows({ rows }: { rows: string[][] }): void {
    this.rows = rows.map((r) => [...r]);
    this.#sort = null;
    this.#editing = null;
    this.#draw();
  }

  setCell({ row, col, value }: { row: number; col: number; value: string }): void {
    while (this.rows.length <= row) this.rows.push([]);
    (this.rows[row] as string[])[col] = value;
    this.#draw();
  }

  /** Add a row at the end, or at index. */
  addRow({ cells, index }: { cells: string[]; index?: number }): void {
    this.rows.splice(index ?? this.rows.length, 0, [...cells]);
    this.#draw();
  }

  deleteRow({ row }: { row: number }): void {
    if (row < 0 || row >= this.rows.length) return;
    this.rows.splice(row, 1);
    if (this.selectedRow >= this.rows.length) this.selectedRow = this.rows.length - 1;
    this.#draw();
  }

  select({ row, col = Math.max(0, this.selectedCol) }: { row: number; col?: number }): void {
    this.selectedRow = row;
    this.selectedCol = col;
    this.#draw();
  }

  /** Order the rows by one column (as text, or as numbers when every cell is a number). */
  sortBy({ col, descending = false }: { col: number; descending?: boolean }): void {
    const values = this.rows.map((r) => r[col] ?? "");
    const numeric = values.every((v) => v.trim() !== "" && Number.isFinite(Number(v)));
    const selected = this.rows[this.selectedRow];
    this.rows.sort((a, b) => {
      const [x, y] = [a[col] ?? "", b[col] ?? ""];
      const order = numeric ? Number(x) - Number(y) : x.localeCompare(y);
      return descending ? -order : order;
    });
    if (selected) this.selectedRow = this.rows.indexOf(selected);
    this.#sort = { col, descending };
    this.#draw();
  }

  /**
   * Answer one cell.
   * @replies row: number - The row.
   * @replies col: number - The column.
   * @replies value: string - The text ("" if empty).
   */
  getCell({ row, col, reply }: { row: number; col: number; reply?: Reply }): void {
    this.reply(reply, { row, col, value: this.rows[row]?.[col] ?? "" });
  }

  /**
   * Answer every row.
   * @replies columns: string[] - Column titles.
   * @replies rows: string[][] - Cells.
   */
  getRows({ reply }: { reply?: Reply }): void {
    this.reply(reply, { columns: [...this.columns], rows: this.rows.map((r) => [...r]) });
  }

  /** From the ui: clicks, double-clicks, keys, and edited cells. */
  uiEvent(e: UiEvent): void {
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    if (e.event === "keydown") return this.#key(e.key ?? "");
    if (e.event === "change") return this.#commit(e.value ?? "");
    const lost = e.event === "dblclick" && e.data?.row === undefined;
    const row = lost ? this.selectedRow : Number(e.data?.row);
    const col = lost ? Math.max(0, this.selectedCol) : Number(e.data?.col ?? 0);
    if (row === -1) {
      if (this.sortable && e.event === "click") this.sortBy({ col, descending: this.#sort?.col === col ? !this.#sort.descending : false });
      return;
    }
    if (!Number.isInteger(row) || row < 0 || row >= this.rows.length) return;
    const value = this.rows[row]?.[col] ?? "";
    if (e.event === "dblclick") {
      if (this.editable) {
        this.#editing = { row, col };
        this.#draw();
      }
      return fire(send, this.onDblClick, "onDblClick", { sender: this.thingId, row, col, value });
    }
    if (this.#editing && (this.#editing.row !== row || this.#editing.col !== col)) this.#editing = null;
    if (row !== this.selectedRow || col !== this.selectedCol) this.select({ row, col });
    fire(send, this.onSelectCell, "onSelectCell", { sender: this.thingId, row, col, value });
  }

  #key(key: string): void {
    if (this.#editing) {
      if (key === "Escape") {
        this.#editing = null;
        this.#draw();
      }
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] };
    const move = moves[key];
    if (move && this.rows.length > 0) {
      const row = Math.max(0, Math.min(this.rows.length - 1, this.selectedRow + move[0]));
      const col = Math.max(0, Math.min(Math.max(this.columns.length, this.rows[row]?.length ?? 1) - 1, Math.max(0, this.selectedCol) + move[1]));
      this.select({ row, col });
      fire((to, a, p) => this.send(to, a, p), this.onSelectCell, "onSelectCell", { sender: this.thingId, row, col, value: this.rows[row]?.[col] ?? "" });
    } else if ((key === "F2" || key === "Enter") && this.editable && this.selectedRow >= 0) {
      this.#editing = { row: this.selectedRow, col: Math.max(0, this.selectedCol) };
      this.#draw();
    }
  }

  #commit(value: string): void {
    const at = this.#editing;
    if (!at) return;
    this.#editing = null;
    this.setCell({ row: at.row, col: at.col, value });
    fire((to, a, p) => this.send(to, a, p), this.onSetEditText, "onSetEditText", { sender: this.thingId, row: at.row, col: at.col, value });
  }

  #draw(): void {
    const width = (c: number): Record<string, string> => (this.widths[c] ? { style: `width:${this.widths[c]}px;min-width:${this.widths[c]}px` } : {});
    const cols = Math.max(this.columns.length, ...this.rows.map((r) => r.length), 0);
    const arrow = (c: number) => (this.#sort?.col === c ? (this.#sort.descending ? " ▾" : " ▴") : "");
    this.#ui.content([
      {
        tag: "table",
        children: [
          ...(this.header ? [{ tag: "thead", children: [{ tag: "tr", children: Array.from({ length: cols }, (_, c) => ({ tag: "th", attrs: { "data-row": "-1", "data-col": String(c), ...width(c) }, text: (this.columns[c] ?? "") + arrow(c) })) }] }] : []),
          {
            tag: "tbody",
            children: this.rows.map((r, row) => ({
              tag: "tr",
              attrs: { "aria-selected": String(this.rowSelect && row === this.selectedRow) },
              children: Array.from({ length: cols }, (_, col) => {
                const editing = this.#editing?.row === row && this.#editing.col === col;
                const selected = !this.rowSelect && row === this.selectedRow && col === this.selectedCol;
                return editing
                  ? { tag: "td", attrs: { "data-row": String(row), "data-col": String(col) }, children: [{ tag: "input", attrs: { type: "text", value: r[col] ?? "", autofocus: "" } }] }
                  : { tag: "td", attrs: { "data-row": String(row), "data-col": String(col), "aria-selected": String(selected), ...width(col) }, text: r[col] ?? "" };
              }),
            })),
          },
        ],
      },
    ]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Grid;
