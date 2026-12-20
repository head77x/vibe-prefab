// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, type UiNode, uiClient } from "../../interfaces/ui.js";

/**
 * What a property grid row edits. header is a section title (with buttons), not a value. address picks a Thing
 * and one of its components ({ thing, component }); handler also picks an action and keeps a JSON payload.
 */
export type FieldKind = "number" | "string" | "boolean" | "color" | "enum" | "vec3" | "json" | "text" | "header" | "address" | "handler";
/** What an address or handler row offers: Things ("" is the row's own Thing), their components, and their actions. */
export type Target = { thing: string; components: { key: string; actions?: string[] }[] };
/**
 * One row: name (sent back in events), label, kind, value; options for enum; targets for address and handler;
 * action / actions name a header's buttons; modified marks a value changed from its default.
 */
export type Field = { name: string; label?: string; type: FieldKind; options?: string[]; value?: unknown; action?: string; actions?: string[]; targets?: Target[]; modified?: boolean; hint?: string };

/** The thing choice that means no address at all (null). */
const NONE = "*none*";

type Ref = { thing?: string; component?: string; action?: string; payload?: Record<string, unknown> };

/**
 * Edits a list of named values, one row each, with an editor that fits each kind (number, text, check box, color,
 * choice, x/y/z, JSON). Like Delphi's TValueListEditor and the object inspector, and Unity's Inspector rows.
 * Header rows split the list into sections, carry buttons (onAction), and fold their rows away with their arrow.
 * Address and handler rows pick from lists of Things, components, and actions instead of typing JSON.
 *
 * @tags ui, control, editor
 */
export class PropertyGrid extends Component {
  /** The rows. */
  fields: Field[] = [];
  /** Width of the label column, in px. */
  labelWidth = 120;
  /** Names of the folded headers. */
  collapsed: string[] = [];
  /** Sent when the person changes a value: { sender, name, value } (value already parsed for its kind). */
  onChange: Handler | null = null;
  /** Sent when the person presses a header's button: { sender, name, action }. */
  onAction: Handler | null = null;
  /** Sent when something dragged (a list item, a file...) is dropped on a row: { sender, name }. */
  onDrop: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-property-grid" });
    this.#ui.style({ overflow: "auto", "font-size": "12px" });
    this.#draw();
    this.#ui.listen("change", this.#me(), "uiEvent", { selector: "[data-name]" });
    this.#ui.listen("click", this.#me(), "uiEvent", { selector: "[data-action]" });
    this.#ui.listen("dragover", this.#me(), "uiEvent", { selector: "[data-drop]", prevent: true });
    this.#ui.listen("drop", this.#me(), "uiEvent", { selector: "[data-drop]", prevent: true });
  }

  /** Show other rows. */
  setFields({ fields }: { fields: Field[] }): void {
    this.fields = fields;
    this.#draw();
  }

  /** Change one row's value without firing onChange. */
  setValue({ name, value }: { name: string; value: unknown }): void {
    const field = this.fields.find((f) => f.name === name);
    if (!field) return;
    field.value = value;
    this.#draw();
  }

  /** From the ui: an editor changed or a header button was pressed. */
  uiEvent(e: UiEvent): void {
    const data = e.data ?? {};
    if (e.event === "dragover") return;
    if (e.event === "drop") return void (data.drop && fire((to, a, p) => this.send(to, a, p), this.onDrop, "onDrop", { sender: this.thingId, name: data.drop }));
    if (e.event === "click" && data.fold !== undefined) {
      const name = data.field ?? "";
      this.collapsed = this.collapsed.includes(name) ? this.collapsed.filter((n) => n !== name) : [...this.collapsed, name];
      return this.#draw();
    }
    if (e.event === "click") {
      if (data.action) fire((to, a, p) => this.send(to, a, p), this.onAction, "onAction", { sender: this.thingId, name: data.field ?? "", action: data.action });
      return;
    }
    const field = this.fields.find((f) => f.name === data.name);
    if (!field) return;
    const value = this.#parse(field, e, data.axis ?? data.part);
    if (value === undefined) {
      this.#draw();
      return;
    }
    field.value = value;
    fire((to, a, p) => this.send(to, a, p), this.onChange, "onChange", { sender: this.thingId, name: field.name, value });
  }

  /** The new value for a field from an editor event, or undefined when the text is not a valid value of its kind. */
  #parse(field: Field, e: UiEvent, axis: string | undefined): unknown {
    const text = e.value ?? "";
    switch (field.type) {
      case "boolean":
        return !!e.checked;
      case "number": {
        const n = Number(text);
        return text.trim() !== "" && Number.isFinite(n) ? n : undefined;
      }
      case "vec3": {
        const n = Number(text);
        if (text.trim() === "" || !Number.isFinite(n)) return undefined;
        const v = Array.isArray(field.value) ? [...(field.value as number[])] : [0, 0, 0];
        v[Number(axis) || 0] = n;
        return v;
      }
      case "json":
        try {
          return JSON.parse(text);
        } catch {
          return undefined;
        }
      case "header":
        return undefined;
      case "address":
      case "handler": {
        const old = (field.value ?? null) as Ref | null;
        if (axis === "payload") {
          if (!old) return undefined;
          try {
            const payload = text.trim() ? (JSON.parse(text) as unknown) : undefined;
            if (payload !== undefined && (typeof payload !== "object" || payload === null || Array.isArray(payload))) return undefined;
            const { payload: _, ...rest } = old;
            return payload ? { ...rest, payload } : rest;
          } catch {
            return undefined;
          }
        }
        if (axis === "thing" && text === NONE) return null;
        const ref: Ref = { ...(old ?? {}) };
        if (axis === "thing") {
          if (text) ref.thing = text;
          else delete ref.thing;
          const first = this.#components(field, text)[0];
          ref.component = first?.key ?? "";
          if (field.type === "handler") ref.action = first?.actions?.[0] ?? "";
        } else if (axis === "component") {
          ref.component = text;
          if (field.type === "handler") ref.action = this.#components(field, ref.thing ?? "").find((c) => c.key === text)?.actions?.[0] ?? "";
        } else if (axis === "action") ref.action = text;
        return ref;
      }
      default:
        return text;
    }
  }

  #components(field: Field, thing: string): { key: string; actions?: string[] }[] {
    return field.targets?.find((t) => t.thing === thing)?.components ?? [];
  }

  #draw(): void {
    const rows: UiNode[] = [];
    let folded = false;
    for (const f of this.fields) {
      if (f.type === "header") folded = this.collapsed.includes(f.name);
      else if (folded) continue;
      rows.push(this.#row(f));
    }
    this.#ui.content(rows);
  }

  #row(f: Field): UiNode {
    const label = f.label ?? f.name;
    if (f.type === "header") {
      const open = !this.collapsed.includes(f.name);
      const children: UiNode[] = [
        { tag: "span", text: open ? "▾" : "▸", attrs: { "data-fold": "", "data-field": f.name, role: "button", "aria-expanded": String(open), style: "cursor:pointer;width:12px" } },
        { tag: "span", text: label, attrs: { style: "flex:1;font-weight:600" } },
      ];
      for (const action of [...(f.action ? [f.action] : []), ...(f.actions ?? [])]) children.push({ tag: "button", text: action, attrs: { type: "button", "data-action": action, "data-field": f.name } });
      return { tag: "div", attrs: { class: "pc-pg-header", style: "display:flex;align-items:center;gap:4px;padding:0 6px;margin-top:6px" }, children };
    }
    return {
      tag: "div",
      attrs: { class: "pc-pg-row", "data-drop": f.name, style: `display:grid;grid-template-columns:${this.labelWidth}px 1fr;gap:6px;align-items:center;padding:2px 8px` },
      children: [{ tag: "label", text: label, attrs: { title: f.hint ?? f.name, style: `overflow:hidden;text-overflow:ellipsis;white-space:nowrap${f.modified ? ";font-weight:600" : ""}` } }, this.#editor(f)],
    };
  }

  #editor(f: Field): UiNode {
    const base = { "data-name": f.name, style: "width:100%;box-sizing:border-box;min-width:0" };
    const v = f.value;
    switch (f.type) {
      case "boolean":
        return { tag: "input", attrs: { ...base, type: "checkbox", style: "justify-self:start", ...(v ? { checked: "" } : {}) } };
      case "number":
        return { tag: "input", attrs: { ...base, type: "number", step: "any", value: String(v ?? 0) } };
      case "color":
        return { tag: "input", attrs: { ...base, type: "color", value: typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "#000000" } };
      case "enum":
        return {
          tag: "select",
          attrs: base,
          children: (f.options ?? []).map((o): UiNode => ({ tag: "option", text: o, attrs: o === v ? { value: o, selected: "" } : { value: o } })),
        };
      case "vec3": {
        const xyz = Array.isArray(v) ? (v as unknown[]) : [0, 0, 0];
        return {
          tag: "div",
          attrs: { style: "display:grid;grid-template-columns:repeat(3,1fr);gap:2px" },
          children: [0, 1, 2].map((axis) => ({ tag: "input", attrs: { ...base, "data-axis": String(axis), type: "number", step: "any", value: String(xyz[axis] ?? 0) } })),
        };
      }
      case "json":
        return { tag: "textarea", attrs: { ...base, rows: "2", spellcheck: "false" }, text: JSON.stringify(v ?? null) };
      case "address":
      case "handler":
        return this.#refEditor(f, base);
      case "text":
        return { tag: "textarea", attrs: { ...base, rows: "3" }, text: String(v ?? "") };
      default:
        return { tag: "input", attrs: { ...base, type: "text", value: String(v ?? "") } };
    }
  }

  /** Lists of Things, components (and actions), and for a handler its payload as JSON. */
  #refEditor(f: Field, base: Record<string, string>): UiNode {
    const ref = (f.value ?? null) as Ref | null;
    const select = (part: string, options: { value: string; text: string }[], current: string): UiNode => ({
      tag: "select",
      attrs: { ...base, "data-part": part },
      children: options.map((o): UiNode => ({ tag: "option", text: o.text, attrs: o.value === current ? { value: o.value, selected: "" } : { value: o.value } })),
    });
    const targets = f.targets ?? [];
    const thing = ref ? (ref.thing ?? "") : NONE;
    const things = [{ value: NONE, text: "(none)" }, ...targets.map((t) => ({ value: t.thing, text: t.thing || "(this Thing)" }))];
    if (ref && !targets.some((t) => t.thing === thing)) things.push({ value: thing, text: `${thing} (missing)` });
    const parts: UiNode[] = [select("thing", things, thing)];
    if (ref) {
      const components = this.#components(f, thing);
      const keys = components.map((c) => ({ value: c.key, text: c.key }));
      if (ref.component && !components.some((c) => c.key === ref.component)) keys.push({ value: ref.component, text: `${ref.component} (missing)` });
      parts.push(select("component", keys, ref.component ?? ""));
      if (f.type === "handler") {
        const actions = (components.find((c) => c.key === ref.component)?.actions ?? []).map((a) => ({ value: a, text: a }));
        if (ref.action && !actions.some((a) => a.value === ref.action)) actions.push({ value: ref.action, text: ref.action });
        if (!ref.action) actions.unshift({ value: "", text: "(same as event)" });
        parts.push(select("action", actions, ref.action ?? ""));
      }
    }
    const row: UiNode = { tag: "div", attrs: { style: `display:grid;grid-template-columns:repeat(${parts.length},1fr);gap:2px` }, children: parts };
    if (f.type !== "handler" || !ref) return row;
    return {
      tag: "div",
      attrs: { style: "display:grid;gap:2px" },
      children: [row, { tag: "input", attrs: { ...base, "data-part": "payload", type: "text", placeholder: "payload JSON (optional)", value: ref.payload ? JSON.stringify(ref.payload) : "" } }],
    };
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default PropertyGrid;
