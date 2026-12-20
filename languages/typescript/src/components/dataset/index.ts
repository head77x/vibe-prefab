// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";

export type FieldType = "string" | "number" | "boolean" | "date";
/** One field (TField / TFieldDef). */
export type FieldDef = { name: string; type?: FieldType; label?: string; required?: boolean; size?: number; min?: number; max?: number; readOnly?: boolean; default?: unknown };
export type DataRecord = Record<string, unknown>;
export type DataState = "browse" | "edit" | "insert";

/** What a dataset tells its subscribers (TDataLink.DataEvent): records only come with reason "data". */
export type DataChange = {
  sender: string;
  reason: "data" | "scroll" | "state" | "field";
  state: DataState;
  fields: FieldDef[];
  recNo: number;
  recordCount: number;
  bof: boolean;
  eof: boolean;
  current: DataRecord | null;
  records?: DataRecord[];
  field?: string;
};

// ----- Filter expressions (TDataSet.Filter): Country = 'Korea' and (Amount >= 100 or Vip) / Name like 'A%' -----

type Token = { kind: "id" | "str" | "num" | "op" | "(" | ")"; text: string };
type Node = { op: string; a?: Node; b?: Node; value?: unknown; field?: string };

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|'((?:[^']|'')*)'|"((?:[^"]|"")*)"|(<>|<=|>=|!=|=|<|>)|([()])|([A-Za-z_\u00c0-\uffff][\w\u00c0-\uffff]*)|\[([^\]]+)\])/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`cannot read the filter at "${src.slice(i).trim()}"`);
    i = re.lastIndex;
    if (m[1] !== undefined) tokens.push({ kind: "num", text: m[1] });
    else if (m[2] !== undefined) tokens.push({ kind: "str", text: m[2].replace(/''/g, "'") });
    else if (m[3] !== undefined) tokens.push({ kind: "str", text: m[3].replace(/""/g, '"') });
    else if (m[4] !== undefined) tokens.push({ kind: "op", text: m[4] === "!=" ? "<>" : m[4] });
    else if (m[5] !== undefined) tokens.push({ kind: m[5] as "(" | ")", text: m[5] });
    else if (m[6] !== undefined) tokens.push({ kind: "id", text: m[6] });
    else tokens.push({ kind: "id", text: m[7] as string });
  }
  return tokens;
}

/**
 * Compile a Delphi-style filter into a test on a record. Fields by name (or [Name With Spaces]); 'text',
 * numbers, true / false / null; = <> < > <= >= like (% and _ wildcards, case-insensitive), is null,
 * is not null, and / or / not, parentheses. An empty filter keeps every record.
 */
export function compileFilter(src: string): (record: DataRecord) => boolean {
  const tokens = tokenize(src);
  if (tokens.length === 0) return () => true;
  let pos = 0;
  const peek = (offset = 0) => tokens[pos + offset];
  const word = (t: Token | undefined, w: string) => t?.kind === "id" && t.text.toLowerCase() === w;
  const expect = (kind: Token["kind"]) => {
    const t = tokens[pos++];
    if (t?.kind !== kind) throw new Error(`expected ${kind} in the filter`);
    return t;
  };
  const value = (): Node => {
    const t = tokens[pos++];
    if (!t) throw new Error("the filter ends too early");
    if (t.kind === "(") {
      const inner = or();
      expect(")");
      return inner;
    }
    if (t.kind === "num") return { op: "lit", value: Number(t.text) };
    if (t.kind === "str") return { op: "lit", value: t.text };
    if (t.kind === "id") {
      const lower = t.text.toLowerCase();
      if (lower === "true" || lower === "false") return { op: "lit", value: lower === "true" };
      if (lower === "null") return { op: "lit", value: null };
      return { op: "field", field: t.text };
    }
    throw new Error(`unexpected "${t.text}" in the filter`);
  };
  const compare = (): Node => {
    if (word(peek(), "not")) {
      pos++;
      return { op: "not", a: compare() };
    }
    const a = value();
    const t = peek();
    if (t?.kind === "op") {
      pos++;
      return { op: t.text, a, b: value() };
    }
    if (word(t, "like")) {
      pos++;
      return { op: "like", a, b: value() };
    }
    if (word(t, "is")) {
      pos++;
      const negate = word(peek(), "not");
      if (negate) pos++;
      if (!word(tokens[pos++], "null")) throw new Error("expected null after is");
      return { op: negate ? "notnull" : "isnull", a };
    }
    return { op: "truthy", a };
  };
  const and = (): Node => {
    let node = compare();
    while (word(peek(), "and")) {
      pos++;
      node = { op: "and", a: node, b: compare() };
    }
    return node;
  };
  const or = (): Node => {
    let node = and();
    while (word(peek(), "or")) {
      pos++;
      node = { op: "or", a: node, b: and() };
    }
    return node;
  };
  const tree = or();
  if (pos < tokens.length) throw new Error(`unexpected "${tokens[pos]?.text}" in the filter`);

  const fieldValue = (r: DataRecord, name: string) => {
    if (name in r) return r[name];
    const key = Object.keys(r).find((k) => k.toLowerCase() === name.toLowerCase());
    return key === undefined ? undefined : r[key];
  };
  const order = (x: unknown, y: unknown) => (typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), undefined, { sensitivity: "accent" }));
  const evaluate = (n: Node, r: DataRecord): unknown => {
    switch (n.op) {
      case "lit":
        return n.value;
      case "field":
        return fieldValue(r, n.field as string);
      case "and":
        return !!evaluate(n.a as Node, r) && !!evaluate(n.b as Node, r);
      case "or":
        return !!evaluate(n.a as Node, r) || !!evaluate(n.b as Node, r);
      case "not":
        return !evaluate(n.a as Node, r);
      case "truthy":
        return !!evaluate(n.a as Node, r);
      case "isnull":
      case "notnull": {
        const v = evaluate(n.a as Node, r);
        return (v === null || v === undefined || v === "") === (n.op === "isnull");
      }
      case "like": {
        const pattern = String(evaluate(n.b as Node, r) ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
        return new RegExp(`^${pattern}$`, "is").test(String(evaluate(n.a as Node, r) ?? ""));
      }
      default: {
        const [x, y] = [evaluate(n.a as Node, r), evaluate(n.b as Node, r)];
        if (y === null) return n.op === "=" ? x === null || x === undefined : n.op === "<>" ? x !== null && x !== undefined : false;
        const c = order(x, y);
        return { "=": c === 0, "<>": c !== 0, "<": c < 0, ">": c > 0, "<=": c <= 0, ">=": c >= 0 }[n.op] ?? false;
      }
    }
  };
  return (record) => !!evaluate(tree, record);
}

/** Convert a value to a field's type (empty text becomes null). */
export function coerce(type: FieldType | undefined, value: unknown): unknown {
  if (value === undefined || value === null || value === "") return type === "boolean" ? false : null;
  switch (type) {
    case "number": {
      const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
      return Number.isFinite(n) ? n : null;
    }
    case "boolean":
      return value === true || value === "true" || value === 1 || value === "1";
    case "date":
      return String(value).slice(0, 10);
    default:
      return String(value);
  }
}

/**
 * Records in memory with a cursor (Delphi's TDataSet: TFDMemTable, TClientDataSet). Field definitions,
 * navigation (First, Prior, Next, Last, Locate), editing (Append / Insert, Edit, SetField, Post, Cancel,
 * Delete; moving the cursor posts first, like Delphi), Filter expressions, IndexFieldNames ("Country;Amount:D"),
 * aggregates, and master-detail (master + masterFields + detailFields). With a storage component it loads
 * its records at start and saves them after every post and delete (as JSON under storageKey).
 *
 * Data-aware controls do not read the dataset: they subscribe, and the dataset tells them about every
 * change (TDataSource + TDataLink). See data-link.
 *
 * @tags data, dataset
 */
export class Dataset extends Component {
  /**
   * The fields: { name, type?: "string" | "number" | "boolean" | "date", label?, required?, size?, min?, max?,
   * readOnly?, default? }. A new record starts with each field's default.
   */
  fields: FieldDef[] = [];
  /** The records: plain objects keyed by field name, such as { id: 1, title: "Milk", done: false }. */
  records: DataRecord[] = [];
  /** Field that identifies a record; new records get the next number when it is a number field (AutoInc). */
  keyField = "id";
  /**
   * A Delphi-style filter expression; "" shows every record. Fields by name (or [Name With Spaces]), 'text',
   * numbers, true / false / null; = <> < > <= >= like (% and _ wildcards, case-insensitive), is null, is not null,
   * and / or / not, parentheses: "Country = 'Korea' and (Amount >= 100 or Vip)", "not done", "Name like 'A%'".
   */
  filter = "";
  /** Sort order, such as "Country;Amount:D" (":D" descending); "" keeps insertion order. */
  indexFieldNames = "";
  /** The master dataset (MasterSource), or null. */
  master: Address | null = null;
  /** Master field(s) and the detail field(s) that must equal them, separated by ";" (MasterFields / IndexFieldNames). */
  masterFields = "";
  /** The detail field(s), in the same order as masterFields. */
  detailFields = "";
  /** Where records are kept between runs (any storage component), or null. */
  storage: Address | null = null;
  /** The storage key the records are saved under, as JSON. */
  storageKey = "dataset";
  /** Sent after the cursor moves: { sender, recNo, current }. */
  onAfterScroll: Handler | null = null;
  /** Sent after a record is saved: { sender, record, inserted }. */
  onAfterPost: Handler | null = null;
  /** Sent after a record is deleted: { sender, record }. */
  onAfterDelete: Handler | null = null;
  /** Sent when a post is refused or a filter cannot be read: { sender, error }. */
  onError: Handler | null = null;

  #view: DataRecord[] = [];
  #recNo = 0;
  #state: DataState = "browse";
  #buffer: DataRecord | null = null;
  #insertAt = 0;
  #subscribers: { to: ResolvedAddress; action: string }[] = [];
  #masterValues: unknown[] | null = null;
  #test: (r: DataRecord) => boolean = () => true;

  start(): void {
    this.records = this.records.map((r) => this.#typed(r));
    this.#compile(this.filter);
    if (this.master) this.send(this.master, "subscribe", { to: this.#me(), action: "onMasterChange" });
    this.#refresh(null);
    if (this.storage) this.send(this.storage, "read", { keys: [this.storageKey], reply: this.replyTo("onLoaded") });
  }

  // ----- subscribers (data links, detail datasets) -----

  /**
   * Hear every change from now on (TDataLink); the subscriber gets the whole state at once. Each change calls
   * the subscriber's action (default "onDataChange") with { sender, reason, state, fields, recNo, recordCount,
   * bof, eof, current, records?, field? }; records (the view: filtered and sorted) come only with reason "data".
   */
  subscribe({ to, action = "onDataChange" }: { to: ResolvedAddress; action?: string }): void {
    this.#subscribers = this.#subscribers.filter((s) => !(s.to.thing === to.thing && s.to.component === to.component));
    this.#subscribers.push({ to, action });
    this.send(to, action, this.#change("data"));
  }

  unsubscribe({ to }: { to: ResolvedAddress }): void {
    this.#subscribers = this.#subscribers.filter((s) => !(s.to.thing === to.thing && s.to.component === to.component));
  }

  // ----- navigation -----

  first(): void {
    this.goto({ recNo: 0 });
  }

  last(): void {
    this.goto({ recNo: this.#view.length - 1 });
  }

  next(): void {
    this.goto({ recNo: this.#recNo + 1 });
  }

  prior(): void {
    this.goto({ recNo: this.#recNo - 1 });
  }

  moveBy({ distance }: { distance: number }): void {
    this.goto({ recNo: this.#recNo + distance });
  }

  /** Move to a record by its position in the current view (RecNo, from 0). */
  goto({ recNo }: { recNo: number }): void {
    if (!this.#autoPost()) return;
    const target = Math.max(0, Math.min(this.#view.length - 1, recNo));
    if (target === this.#recNo || this.#view.length === 0) return;
    this.#recNo = target;
    this.#scrolled();
  }

  /**
   * Move to the first record whose field equals the value (Locate).
   * @replies found: boolean - A record was found and is now current.
   * @replies recNo: number - Its position.
   */
  locate({ field, value, partial = false, caseInsensitive = false, reply }: { field: string; value: unknown; partial?: boolean; caseInsensitive?: boolean; reply?: Reply }): void {
    const norm = (v: unknown) => (caseInsensitive ? String(v ?? "").toLowerCase() : String(v ?? ""));
    const index = this.#view.findIndex((r) => (partial ? norm(r[field]).startsWith(norm(value)) : norm(r[field]) === norm(value)));
    if (index >= 0 && this.#autoPost()) {
      if (index !== this.#recNo) {
        this.#recNo = index;
        this.#scrolled();
      }
    }
    this.reply(reply, { found: index >= 0, recNo: index });
  }

  // ----- editing -----

  /** Start editing the current record (Edit). */
  edit(): void {
    if (this.#state !== "browse" || !this.#view[this.#recNo]) return;
    this.#buffer = { ...(this.#view[this.#recNo] as DataRecord) };
    this.#setState("edit");
  }

  /** Add a new record at the end (Append) and start editing it. */
  append(): void {
    this.#startInsert(true);
  }

  /** Add a new record before the current one (Insert) and start editing it. */
  insert(): void {
    this.#startInsert(false);
  }

  /** Change one field of the current record, starting an edit if needed (FieldByName(...).Value := …, AutoEdit). */
  setField({ field, value }: { field: string; value: unknown }): void {
    const def = this.fields.find((f) => f.name === field);
    if (def?.readOnly) return this.#error(`${def.label ?? field} is read-only`);
    if (this.#state === "browse") this.edit();
    if (!this.#buffer) return;
    this.#buffer[field] = coerce(def?.type, value);
    this.#notify("field", field);
  }

  /**
   * Save the edited record (Post). Required, size, min, and max are checked first.
   * @replies record: DataRecord - The saved record.
   */
  post({ reply }: { reply?: Reply } = {}): void {
    if (this.#state === "browse" || !this.#buffer) return this.reply(reply, { error: "not editing" });
    const problem = this.#validate(this.#buffer);
    if (problem) {
      this.#error(problem);
      return this.reply(reply, { error: problem });
    }
    const record = this.#buffer;
    const inserted = this.#state === "insert";
    if (inserted) {
      this.records.splice(this.#insertAt, 0, record);
    } else {
      const old = this.#view[this.#recNo] as DataRecord;
      this.records[this.records.indexOf(old)] = record;
    }
    this.#buffer = null;
    this.#state = "browse";
    this.#refresh(record);
    this.#save();
    fire((to, a, p) => this.send(to, a, p), this.onAfterPost, "onAfterPost", { sender: this.thingId, record: { ...record }, inserted });
    this.reply(reply, { record: { ...record } });
  }

  /** Drop the changes (Cancel). */
  cancel(): void {
    if (this.#state === "browse") return;
    this.#buffer = null;
    this.#setState("browse");
    this.#notify("data");
  }

  /** Delete the current record (Delete). */
  delete(): void {
    if (this.#state !== "browse") return this.cancel();
    const record = this.#view[this.#recNo];
    if (!record) return;
    this.records.splice(this.records.indexOf(record), 1);
    this.#refresh(this.#view[this.#recNo + 1] ?? this.#view[this.#recNo - 1] ?? null);
    this.#save();
    fire((to, a, p) => this.send(to, a, p), this.onAfterDelete, "onAfterDelete", { sender: this.thingId, record: { ...record } });
  }

  /** Remove every record (EmptyDataSet). */
  emptyDataSet(): void {
    this.cancel();
    this.records = [];
    this.#refresh(null);
    this.#save();
  }

  /** Replace every record (LoadFromStream / Data := …). */
  loadRecords({ records }: { records: DataRecord[] }): void {
    this.cancel();
    this.records = records.map((r) => this.#typed(r));
    this.#refresh(null);
  }

  /** Show the view again (Refresh). */
  refresh(): void {
    this.#refresh(this.#view[this.#recNo] ?? null);
  }

  // ----- view -----

  setFilter({ filter }: { filter: string }): void {
    if (!this.#autoPost() || !this.#compile(filter)) return;
    this.filter = filter;
    this.#refresh(this.#view[this.#recNo] ?? null);
  }

  setIndex({ indexFieldNames }: { indexFieldNames: string }): void {
    if (!this.#autoPost()) return;
    this.indexFieldNames = indexFieldNames;
    this.#refresh(this.#view[this.#recNo] ?? null);
  }

  /** From the master dataset (detail datasets only). */
  onMasterChange(change: DataChange): void {
    const names = this.masterFields.split(";").map((s) => s.trim()).filter(Boolean);
    const values = change.current && change.state !== "insert" ? names.map((n) => change.current?.[n]) : null;
    if (JSON.stringify(values) === JSON.stringify(this.#masterValues)) return;
    this.cancel();
    this.#masterValues = values;
    this.#refresh(null);
  }

  // ----- reading -----

  /**
   * Answer the current record and state.
   * @replies current: DataRecord | null - The current record (with unsaved changes while editing).
   * @replies recNo: number - Its position.
   * @replies recordCount: number - Records in the view.
   * @replies state: DataState - browse, edit, or insert.
   */
  getCurrent({ reply }: { reply?: Reply }): void {
    const c = this.#change("scroll");
    this.reply(reply, { current: c.current, recNo: c.recNo, recordCount: c.recordCount, state: c.state });
  }

  /**
   * Answer the records in the view (filtered, sorted, and limited to the master record), or, with where, every
   * record that matches that filter expression whatever the view shows ("" matches every record).
   * @replies records: DataRecord[] - The records.
   * @replies fields: FieldDef[] - The field definitions.
   */
  getRecords({ where, reply }: { where?: string; reply?: Reply }): void {
    const records = this.#matching(where, reply);
    if (records) this.reply(reply, { records: records.map((r) => ({ ...r })), fields: this.fields.map((f) => ({ ...f })) });
  }

  /**
   * Delete every record that matches a filter expression, whatever the view shows (DELETE … WHERE), and save once.
   * onAfterDelete is sent for each.
   * @replies deleted: number - How many records were deleted.
   */
  deleteWhere({ where, reply }: { where: string; reply?: Reply }): void {
    const doomed = this.#matching(where, reply);
    if (!doomed) return;
    if (this.#state !== "browse") this.cancel();
    if (doomed.length > 0) {
      const current = this.#view[this.#recNo] ?? null;
      this.records = this.records.filter((r) => !doomed.includes(r));
      this.#refresh(current && !doomed.includes(current) ? current : null);
      this.#save();
      for (const record of doomed) fire((to, a, p) => this.send(to, a, p), this.onAfterDelete, "onAfterDelete", { sender: this.thingId, record: { ...record } });
    }
    this.reply(reply, { deleted: doomed.length });
  }

  /**
   * Compute sum, avg, min, max, or count of a field over the view (TAggregateField), or, with where, over every
   * record that matches that filter expression whatever the view shows ("" means every record), such as counting
   * the tasks left with where "not done" while the view shows only the done ones.
   * @replies value: number | null - The result (null for no values).
   * @replies op: string - The operation.
   * @replies field: string - The field.
   */
  aggregate({ field, op, where, reply }: { field: string; op: "sum" | "avg" | "min" | "max" | "count"; where?: string; reply?: Reply }): void {
    const records = this.#matching(where, reply);
    if (!records) return;
    const values = records.map((r) => r[field]).filter((v) => v !== null && v !== undefined && v !== "");
    const numbers = values.map(Number).filter(Number.isFinite);
    const result =
      op === "count" ? values.length
      : numbers.length === 0 ? null
      : op === "sum" ? numbers.reduce((a, b) => a + b, 0)
      : op === "avg" ? numbers.reduce((a, b) => a + b, 0) / numbers.length
      : op === "min" ? Math.min(...numbers)
      : Math.max(...numbers);
    this.reply(reply, { value: result, op, field });
  }

  /** The view, or with where every record that matches it; null (after answering { error }) when it cannot be read. */
  #matching(where: string | undefined, reply: Reply | undefined): DataRecord[] | null {
    if (where === undefined) return this.#view;
    try {
      const test = compileFilter(where);
      return this.records.filter((r) => test(r));
    } catch (e) {
      const error = `cannot read the filter: ${(e as Error).message}`;
      this.reply(reply, { error });
      this.#error(error);
      return null;
    }
  }

  /** From the storage: the saved records. */
  onLoaded({ entries, error }: { entries?: { key: string; text: string }[]; error?: string }): void {
    if (error) return this.#error(error);
    const text = entries?.[0]?.text;
    if (!text) return;
    try {
      const records = JSON.parse(text) as DataRecord[];
      if (Array.isArray(records)) this.loadRecords({ records });
    } catch {
      this.#error(`stored data under "${this.storageKey}" is not valid JSON`);
    }
  }

  // ----- internals -----

  #startInsert(atEnd: boolean): void {
    if (!this.#autoPost()) return;
    const record: DataRecord = {};
    for (const f of this.fields) record[f.name] = f.default !== undefined ? coerce(f.type, f.default) : f.type === "boolean" ? false : null;
    const key = this.fields.find((f) => f.name === this.keyField);
    if (key?.type === "number") record[this.keyField] = Math.max(0, ...this.records.map((r) => Number(r[this.keyField]) || 0)) + 1;
    // A detail record belongs to the current master record.
    const details = this.detailFields.split(";").map((s) => s.trim()).filter(Boolean);
    details.forEach((name, i) => {
      if (this.#masterValues) record[name] = this.#masterValues[i];
    });
    const current = this.#view[this.#recNo];
    this.#insertAt = atEnd || !current ? this.records.length : this.records.indexOf(current);
    this.#buffer = record;
    this.#setState("insert");
  }

  /** Post pending changes before moving (Delphi does this too). False when the post was refused. */
  #autoPost(): boolean {
    if (this.#state === "browse") return true;
    this.post({});
    return (this.#state as DataState) === "browse";
  }

  #validate(r: DataRecord): string {
    for (const f of this.fields) {
      const v = r[f.name];
      const name = f.label ?? f.name;
      if (f.required && (v === null || v === undefined || v === "")) return `${name} is required`;
      if (f.size && typeof v === "string" && v.length > f.size) return `${name} is longer than ${f.size} characters`;
      if (typeof v === "number" && f.min !== undefined && v < f.min) return `${name} must be at least ${f.min}`;
      if (typeof v === "number" && f.max !== undefined && v > f.max) return `${name} must be at most ${f.max}`;
    }
    const key = r[this.keyField];
    if (key !== null && key !== undefined && this.fields.some((f) => f.name === this.keyField)) {
      const old = this.#state === "edit" ? this.#view[this.#recNo] : undefined;
      if (this.records.some((o) => o !== old && o[this.keyField] === key)) return `${this.keyField} ${String(key)} already exists`;
    }
    return "";
  }

  #compile(filter: string): boolean {
    try {
      this.#test = compileFilter(filter);
      return true;
    } catch (error) {
      this.#error(`filter: ${(error as Error).message}`);
      return false;
    }
  }

  #typed(r: DataRecord): DataRecord {
    const out: DataRecord = { ...r };
    for (const f of this.fields) out[f.name] = coerce(f.type, r[f.name] ?? f.default);
    return out;
  }

  /** Rebuild the view (master, filter, order) and keep the cursor on `keep` if it is still shown. */
  #refresh(keep: DataRecord | null): void {
    const details = this.detailFields.split(";").map((s) => s.trim()).filter(Boolean);
    let view = this.records;
    if (this.master) view = this.#masterValues ? view.filter((r) => details.every((d, i) => r[d] === this.#masterValues?.[i])) : [];
    view = view.filter((r) => this.#test(r));
    const keys = this.indexFieldNames.split(";").map((s) => s.trim()).filter(Boolean).map((k) => {
      const [name, dir] = k.split(":");
      return { name: (name ?? "").trim(), desc: (dir ?? "").trim().toUpperCase() === "D" };
    });
    if (keys.length > 0) {
      view = [...view].sort((a, b) => {
        for (const k of keys) {
          const [x, y] = [a[k.name], b[k.name]];
          const c = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""));
          if (c !== 0) return k.desc ? -c : c;
        }
        return 0;
      });
    }
    this.#view = view;
    const at = keep ? view.indexOf(keep) : -1;
    this.#recNo = at >= 0 ? at : Math.min(Math.max(0, this.#recNo), Math.max(0, view.length - 1));
    if (!keep) this.#recNo = Math.min(this.#recNo, Math.max(0, view.length - 1));
    this.#notify("data");
    this.#afterScroll();
  }

  #scrolled(): void {
    this.#notify("scroll");
    this.#afterScroll();
  }

  #afterScroll(): void {
    fire((to, a, p) => this.send(to, a, p), this.onAfterScroll, "onAfterScroll", { sender: this.thingId, recNo: this.#recNo, current: this.#view[this.#recNo] ? { ...(this.#view[this.#recNo] as DataRecord) } : null });
  }

  #setState(state: DataState): void {
    this.#state = state;
    this.#notify("state");
  }

  #change(reason: DataChange["reason"], field?: string): DataChange {
    const inserting = this.#state === "insert";
    const current = this.#buffer ?? this.#view[this.#recNo] ?? null;
    const change: DataChange = {
      sender: this.thingId,
      reason,
      state: this.#state,
      fields: this.fields.map((f) => ({ ...f })),
      recNo: inserting ? -1 : this.#view.length > 0 ? this.#recNo : -1,
      recordCount: this.#view.length,
      bof: this.#view.length === 0 || this.#recNo === 0,
      eof: this.#view.length === 0 || this.#recNo >= this.#view.length - 1,
      current: current ? { ...current } : null,
    };
    if (reason === "data") change.records = this.#view.map((r) => ({ ...r }));
    if (field) change.field = field;
    return change;
  }

  #notify(reason: DataChange["reason"], field?: string): void {
    if (this.#subscribers.length === 0) return;
    const change = this.#change(reason, field);
    for (const s of this.#subscribers) this.send(s.to, s.action, change);
  }

  #save(): void {
    if (this.storage) this.send(this.storage, "write", { key: this.storageKey, text: JSON.stringify(this.records) });
  }

  #error(error: string): void {
    fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, error });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Dataset;
