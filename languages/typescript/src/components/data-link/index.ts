// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Payload, type ResolvedAddress } from "../../framework/component.js";
import type { DataChange, DataRecord, FieldDef } from "../dataset/index.js";

/** Which kind of control the link drives. */
export type LinkKind = "edit" | "memo" | "label" | "check" | "combo" | "date" | "slider" | "progress" | "radio" | "color" | "image" | "grid" | "list" | "navigator";

/** The component key each kind's widget has on its Thing unless `widget` says otherwise. */
const WIDGET_KEYS: Record<LinkKind, string> = {
  edit: "edit",
  memo: "memo",
  label: "label",
  check: "check",
  combo: "combo",
  date: "date",
  slider: "slider",
  progress: "progress",
  radio: "group",
  color: "color",
  image: "image",
  grid: "grid",
  list: "list",
  navigator: "buttons",
};

const NAVIGATOR = [
  { name: "first", icon: "⏮", hint: "First" },
  { name: "prior", icon: "◀", hint: "Prior" },
  { name: "next", icon: "▶", hint: "Next" },
  { name: "last", icon: "⏭", hint: "Last" },
  { name: "sep", kind: "separator" },
  { name: "append", icon: "＋", hint: "Insert" },
  { name: "delete", icon: "－", hint: "Delete" },
  { name: "edit", icon: "✎", hint: "Edit" },
  { name: "post", icon: "✓", hint: "Post" },
  { name: "cancel", icon: "✕", hint: "Cancel" },
  { name: "refresh", icon: "⟳", hint: "Refresh" },
] as const;

/** A field value as text for display ("" for null). */
export function displayValue(v: unknown): string {
  return v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "True" : "False") : String(v);
}

/**
 * Connects a control on the same Thing to a dataset (Delphi's TDataSource with a data-aware control:
 * TDBEdit, TDBMemo, TDBText, TDBCheckBox, TDBComboBox, TDBRadioGroup, TDBImage, TDBGrid, TDBListBox,
 * TDBNavigator; LiveBindings' TLinkControlToField). Put it next to the widget and point the widget's
 * change event at this link: edits, combos, dates, sliders, colors, check boxes, and radio groups
 * → action "changed"; a grid's onSelectCell → "changed" and onSetEditText → "edited"; a list's onClick →
 * "changed"; a navigator's onClick → "changed". The link subscribes to the dataset, shows the field (or
 * the records), and turns the person's changes into setField / goto / navigation.
 *
 * @tags data, ui, vcl, data-controls
 */
export class DataLink extends Component {
  /** The dataset (DataSource.DataSet). */
  dataset: Address | null = null;
  /** The field shown (DataField); grids and navigators use none. */
  field = "";
  /** What the widget is: "edit", "memo", "label", "check", "combo", "date", "slider", "progress", "radio", "color", "image", "grid", "list", or "navigator". */
  kind: LinkKind = "edit";
  /**
   * The widget component on this Thing; null means the key for the kind: edit → "edit", memo → "memo", label →
   * "label", check → "check", combo → "combo", date → "date", slider → "slider", progress → "progress", radio →
   * "group", color → "color", image → "image", grid → "grid", list → "list", navigator → "buttons".
   */
  widget: Address | null = null;
  /** Fields shown as grid columns, in order; empty means every field. */
  columns: string[] = [];
  /** Stored value for each radio item, in item order (TDBRadioGroup.Values). */
  values: string[] = [];
  /** Ignore the person's changes (ReadOnly). */
  readOnly = false;

  #fields: FieldDef[] = [];
  #records: DataRecord[] = [];
  #last: DataChange | null = null;
  #shown: string | null = null;

  start(): void {
    if (this.dataset) this.send(this.dataset, "subscribe", { to: this.#me(), action: "onDataChange" });
    if (this.kind === "navigator") this.#widget("setButtons", { buttons: this.#navigatorButtons(null) });
  }

  destroy(): void {
    if (this.dataset) this.send(this.dataset, "unsubscribe", { to: this.#me() });
  }

  /** From the dataset: something changed. */
  onDataChange(change: DataChange): void {
    this.#last = change;
    this.#fields = change.fields;
    if (change.records) this.#records = change.records;
    switch (this.kind) {
      case "grid":
        return this.#showGrid(change);
      case "list":
        if (change.records) this.#widget("setItems", { items: this.#records.map((r) => displayValue(r[this.field])), itemIndex: change.recNo });
        else this.#widget("setItemIndex", { itemIndex: change.recNo });
        return;
      case "navigator":
        return this.#widget("setButtons", { buttons: this.#navigatorButtons(change) });
      default:
        return this.#showValue(change.current?.[this.field] ?? null);
    }
  }

  /** From the widget: the person changed the value, picked a row or item, or pressed a navigator button. */
  changed(payload: Payload): void {
    if (!this.dataset) return;
    if (this.kind === "navigator") {
      const name = String(payload.name ?? "");
      if (NAVIGATOR.some((b) => b.name === name && !("kind" in b))) this.send(this.dataset, name);
      return;
    }
    if (this.kind === "grid" || this.kind === "list") {
      const row = Number(this.kind === "grid" ? payload.row : payload.itemIndex);
      if (Number.isInteger(row) && row >= 0 && row !== this.#last?.recNo) this.send(this.dataset, "goto", { recNo: row });
      return;
    }
    if (this.readOnly) return;
    const value = this.#read(payload);
    if (value === undefined) return;
    this.#shown = displayValue(value);
    this.send(this.dataset, "setField", { field: this.field, value });
  }

  /** From a grid: a cell was edited (OnSetEditText). */
  edited({ row, col, value }: { row?: number; col?: number; value?: string }): void {
    if (!this.dataset || this.readOnly || row === undefined || col === undefined) return;
    const field = this.#columnFields()[col];
    if (!field) return;
    if (this.#fields.find((f) => f.name === field)?.readOnly) {
      // The grid already shows the typed text: put the stored value back.
      return this.#widget("setCell", { row, col, value: displayValue(this.#records[row]?.[field]) });
    }
    if (row !== this.#last?.recNo) this.send(this.dataset, "goto", { recNo: row });
    this.send(this.dataset, "setField", { field, value });
    this.send(this.dataset, "post");
  }

  #read(p: Payload): unknown {
    switch (this.kind) {
      case "edit":
      case "memo":
      case "combo":
        return p.text;
      case "check":
        return p.checked;
      case "date":
        return p.value;
      case "slider":
        return p.position;
      case "color":
        return p.color;
      case "radio":
        return this.values[Number(p.itemIndex)] ?? p.item;
      default:
        return undefined;
    }
  }

  #showValue(v: unknown): void {
    const text = displayValue(v);
    if (text === this.#shown && this.kind !== "label") return;
    this.#shown = text;
    switch (this.kind) {
      case "edit":
      case "memo":
      case "combo":
        return this.#widget("setText", { text });
      case "label":
        return this.#widget("setCaption", { caption: text });
      case "check":
        return this.#widget("setChecked", { checked: v === true });
      case "date":
        return this.#widget("setValue", { value: text });
      case "slider":
      case "progress":
        return this.#widget("setPosition", { position: Number(v) || 0 });
      case "color":
        return this.#widget("setColor", { color: text || "#000000" });
      case "image":
        return this.#widget("load", { src: text });
      case "radio":
        return this.#widget("setItemIndex", { itemIndex: this.values.indexOf(text) });
    }
  }

  #columnFields(): string[] {
    return this.columns.length > 0 ? this.columns : this.#fields.map((f) => f.name);
  }

  #showGrid(change: DataChange): void {
    const names = this.#columnFields();
    const row = (r: DataRecord) => names.map((n) => displayValue(r[n]));
    if (change.reason === "data") {
      this.#widget("setColumns", { columns: names.map((n) => this.#fields.find((f) => f.name === n)?.label ?? n) });
      this.#widget("setRows", { rows: this.#records.map(row) });
    }
    if (change.state === "insert" && change.current) {
      if (change.reason === "state") this.#widget("addRow", { cells: row(change.current) });
      else names.forEach((n, col) => this.#widget("setCell", { row: this.#records.length, col, value: displayValue(change.current?.[n]) }));
      return this.#widget("select", { row: this.#records.length });
    }
    if (change.reason === "field" && change.current && change.recNo >= 0) {
      const col = names.indexOf(change.field ?? "");
      if (col >= 0) this.#widget("setCell", { row: change.recNo, col, value: displayValue(change.current[names[col] as string]) });
    }
    if (change.reason === "state" && change.state === "browse") this.#widget("setRows", { rows: this.#records.map(row) });
    if (change.recNo >= 0) this.#widget("select", { row: change.recNo });
  }

  #navigatorButtons(c: DataChange | null): Record<string, unknown>[] {
    const browsing = !c || c.state === "browse";
    const any = (c?.recordCount ?? 0) > 0;
    const enabled: Record<string, boolean> = {
      first: !!c && !c.bof,
      prior: !!c && !c.bof,
      next: !!c && !c.eof,
      last: !!c && !c.eof,
      append: !!c,
      delete: browsing && any,
      edit: browsing && any,
      post: !browsing,
      cancel: !browsing,
      refresh: !!c && browsing,
    };
    return NAVIGATOR.map((b) => ("kind" in b ? { ...b } : { ...b, enabled: enabled[b.name] ?? true }));
  }

  #widget(action: string, payload: Payload): void {
    this.send(this.widget ?? { component: WIDGET_KEYS[this.kind] }, action, payload);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default DataLink;
