// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { type UiEvent, uiClient } from "../../interfaces/ui.js";
import type { TreeNode } from "../document-tree/index.js";
import {
  type BoolMark,
  caret,
  clampPoint,
  clampSelection,
  deleteBackward,
  deleteForward,
  diff,
  type Doc,
  formatRange,
  fromTree,
  insertText,
  listSlots,
  marksAt,
  patchMarks,
  rangeHasMark,
  rangeOf,
  render,
  type RichMark,
  type RichPoint,
  type RichSelection,
  sanitizeMarks,
  slotIds,
  slotRuns,
  splitBlock,
} from "./model.js";

type FormatPatch = { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; background?: string; fontFamily?: string; fontSize?: number };

/**
 * Types into a rich-text document that a document-tree holds: the caret, typing, Korean and other IME input,
 * deleting, Enter, and inline marks (font, size, bold, italic, underline, strike, color, background).
 * The document-tree keeps the text and its undo; this component turns each edit into tree operations,
 * sends them with the caret before and after (so undo puts the caret back), and draws the tree it hears.
 * Tree: block { style: paragraph | heading | bullet | number, level } and table > row > cell, each holding
 * run { text, …marks }. Change block styles, tables, and whole documents with the document-tree's own apply,
 * load, undo, and redo; getSelection names the nodes under the caret. Put this component in the
 * document-tree's listeners.
 *
 * @tags ui, control, text
 */
export class RichTextEditor extends Component {
  /** Grey text shown while the document is one empty block. */
  placeholder = "";
  /** When true, typing and formatting are refused. */
  readOnly = false;
  /** The document-tree that holds the text. */
  document: Address = { component: "document" };
  /** The ui that draws the editor. */
  ui: Address = { thing: "ui", component: "ui" };

  #doc: Doc | null = null;
  #selection: RichSelection = caret(0, 0);
  /** Marks for the next insert when the caret is collapsed. */
  #pending: RichMark | null = null;

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    const attrs: Record<string, string> = { class: "pc-rich-text", contenteditable: this.readOnly ? "false" : "true", role: "textbox", "aria-multiline": "true", spellcheck: "true" };
    if (this.placeholder) attrs["aria-placeholder"] = this.placeholder;
    this.#ui.mount("div", attrs);
    const me = this.#me();
    this.#ui.listen("beforeinput", me, "uiEvent", { preserveComposition: true });
    for (const event of ["compositionend", "pointerup", "keyup"]) this.#ui.listen(event, me, "uiEvent");
    this.send(this.document, "get", { reply: this.replyTo("onChanged") });
  }

  /** From the document-tree (as a listener, or the answer to get): draw the tree; a selection that comes with it places the caret. */
  onChanged({ tree, node, selection }: { tree?: TreeNode; node?: TreeNode; selection?: RichSelection }): void {
    const next = tree ?? node;
    if (!next || typeof next !== "object") return;
    this.#doc = fromTree(next);
    if (selection?.anchor) {
      this.#selection = clampSelection(this.#doc, selection);
      this.#pending = null;
    } else this.#selection = clampSelection(this.#doc, this.#selection);
    this.#render();
  }

  /**
   * Answer the caret or range, and the ids of the tree nodes (blocks and cells) it covers, so a toolbar can
   * restyle those blocks or edit the table around them with the document-tree.
   * @replies anchor: RichPoint - Where the selection starts.
   * @replies focus: RichPoint - Where it ends (the caret when they match).
   * @replies nodes: string[] - Ids of the blocks and cells from the start to the end, in order.
   */
  getSelection({ reply }: { reply?: Reply }): void {
    const { start, end } = rangeOf(this.#selection);
    const ids = this.#doc ? slotIds(this.#doc).slice(start.slot, end.slot + 1) : [];
    this.reply(reply, { anchor: { ...this.#selection.anchor }, focus: { ...this.#selection.focus }, nodes: ids.filter((id): id is string => !!id) });
  }

  /**
   * Move the caret or range. focus defaults to anchor.
   * @replies anchor: RichPoint - The anchor after clamping.
   * @replies focus: RichPoint - The focus after clamping.
   */
  setSelection({ anchor, focus, reply }: { anchor: RichPoint; focus?: RichPoint; reply?: Reply }): void {
    const wanted = { anchor, focus: focus ?? anchor };
    this.#selection = this.#doc ? clampSelection(this.#doc, wanted) : wanted;
    this.#pending = null;
    this.#placeCaret();
    this.reply(reply, { anchor: { ...this.#selection.anchor }, focus: { ...this.#selection.focus } });
  }

  /**
   * Type text at the selection (a range is replaced). A newline splits the block; in a table cell it is a line break.
   * @replies error: string - Why nothing was typed.
   */
  insertText({ text, reply }: { text: string; reply?: Reply }): void {
    if (typeof text !== "string") return this.reply(reply, { error: "text must be a string." });
    const marks = this.#pending;
    this.#edit(reply, (doc, selection) => {
      let at = selection;
      text.split(/\r?\n/).forEach((part, index) => {
        if (index > 0) at = splitBlock(doc, at);
        if (part) at = insertText(doc, at, part, marks);
      });
      return at;
    });
  }

  /**
   * Delete the selection, or one character when it is a caret: direction "backward" (Backspace) or "forward" (Delete).
   * @replies error: string - Why nothing was deleted.
   */
  deleteText({ direction = "backward", reply }: { direction?: "backward" | "forward"; reply?: Reply }): void {
    this.#edit(reply, (doc, selection) => (direction === "forward" ? deleteForward(doc, selection) : deleteBackward(doc, selection)));
  }

  /**
   * Apply inline marks to the selection; on a collapsed caret they apply to the next text typed.
   * An empty string clears color, background, or fontFamily; fontSize 0 clears the size.
   * @replies error: string - Why nothing changed.
   */
  applyFormat({ reply, ...patch }: FormatPatch & { reply?: Reply }): void {
    const clean = this.#formatPatch(patch);
    if (rangeOf(this.#selection).collapsed) {
      if (!this.#ready(reply)) return;
      this.#pending = patchMarks(this.#pending ?? this.#marksHere(), clean);
      return;
    }
    this.#edit(reply, (doc, selection) => {
      formatRange(doc, selection, (marks) => patchMarks(marks, clean));
      return selection;
    });
  }

  /**
   * Turn bold, italic, underline, or strike on or off for the selection (or for the next text typed).
   * @replies error: string - Why nothing changed.
   */
  toggleFormat({ mark, reply }: { mark: BoolMark; reply?: Reply }): void {
    if (mark !== "bold" && mark !== "italic" && mark !== "underline" && mark !== "strike") return this.reply(reply, { error: "The mark is not an inline toggle." });
    if (rangeOf(this.#selection).collapsed) {
      if (!this.#ready(reply)) return;
      const base = { ...(this.#pending ?? this.#marksHere()) };
      if (base[mark]) delete base[mark];
      else base[mark] = true;
      this.#pending = base;
      return;
    }
    this.#edit(reply, (doc, selection) => {
      const enable = !rangeHasMark(doc, selection, mark);
      formatRange(doc, selection, (marks) => patchMarks(marks, { [mark]: enable }));
      return selection;
    });
  }

  /** Switch read-only (the text stays; typing and formatting stop). */
  setReadOnly({ readOnly }: { readOnly: boolean }): void {
    this.readOnly = readOnly;
    this.#ui.attrs({ contenteditable: readOnly ? "false" : "true", "aria-readonly": readOnly ? "true" : null });
  }

  /** From the ui: typing, committed IME text, paste, and caret moves. */
  uiEvent(event: UiEvent): void {
    if (event.event === "compositionend") {
      this.#selectFrom(event.data);
      if (event.value) this.insertText({ text: event.value });
      return;
    }
    if (event.event !== "beforeinput") {
      this.#selectFrom(event.data);
      return;
    }
    this.#selectFrom(event.data);
    switch (event.inputType) {
      case "insertText":
      case "insertReplacementText":
      case "insertFromPaste":
      case "insertFromDrop":
        if (event.value) this.insertText({ text: event.value });
        return;
      case "insertParagraph":
      case "insertLineBreak":
        return this.insertText({ text: "\n" });
      case "deleteContentBackward":
      case "deleteWordBackward":
        return this.deleteText({ direction: "backward" });
      case "deleteContentForward":
      case "deleteWordForward":
        return this.deleteText({ direction: "forward" });
      case "deleteByCut":
        return this.#edit(undefined, (doc, selection) => deleteBackward(doc, selection));
      case "formatBold":
        return this.toggleFormat({ mark: "bold" });
      case "formatItalic":
        return this.toggleFormat({ mark: "italic" });
      case "formatUnderline":
        return this.toggleFormat({ mark: "underline" });
      case "formatStrikeThrough":
        return this.toggleFormat({ mark: "strike" });
      case "historyUndo":
        if (!this.readOnly) this.send(this.document, "undo", {});
        return;
      case "historyRedo":
        if (!this.readOnly) this.send(this.document, "redo", {});
        return;
      default:
        return;
    }
  }

  #ready(reply: Reply | undefined): boolean {
    if (this.readOnly) {
      this.reply(reply, { error: "The editor is read-only." });
      return false;
    }
    if (!this.#doc) {
      this.reply(reply, { error: "The document has not arrived yet." });
      return false;
    }
    return true;
  }

  /** Run an edit on a copy, then send the difference to the document-tree as one step with the caret before and after. */
  #edit(reply: Reply | undefined, edit: (doc: Doc, selection: RichSelection) => RichSelection): void {
    if (!this.#ready(reply) || !this.#doc) return;
    this.#pending = null;
    const before = clampSelection(this.#doc, this.#selection);
    const work = structuredClone(this.#doc);
    const after = clampSelection(work, edit(work, before));
    const ops = diff(this.#doc, work);
    this.#selection = after;
    if (ops.length === 0) return this.#placeCaret();
    this.send(this.document, "apply", { ops, selection: { before, after } });
  }

  #marksHere(): RichMark {
    if (!this.#doc) return {};
    const point = rangeOf(this.#selection).start;
    const slot = listSlots(this.#doc)[point.slot];
    return slot ? marksAt(slotRuns(this.#doc, slot), point.offset) : {};
  }

  #formatPatch(patch: FormatPatch): RichMark {
    const next: RichMark = {};
    for (const key of ["bold", "italic", "underline", "strike"] as const) if (typeof patch[key] === "boolean") next[key] = patch[key];
    for (const key of ["color", "background", "fontFamily", "fontSize"] as const) {
      const value = patch[key];
      if (value === undefined) continue;
      if (value === "" || value === 0) (next as Record<string, unknown>)[key] = value;
      else {
        const safe = sanitizeMarks({ [key]: value })[key];
        if (safe !== undefined) (next as Record<string, unknown>)[key] = safe;
      }
    }
    return next;
  }

  #selectFrom(data: Record<string, string> | undefined): void {
    if (!this.#doc || !data || data.slot === undefined || data.offset === undefined) return;
    const anchor = clampPoint(this.#doc, { slot: Number(data.slot), offset: Number(data.offset) });
    const focus = clampPoint(this.#doc, { slot: Number(data.endSlot ?? data.slot), offset: Number(data.endOffset ?? data.offset) });
    const { anchor: a, focus: f } = this.#selection;
    if (anchor.slot !== a.slot || anchor.offset !== a.offset || focus.slot !== f.slot || focus.offset !== f.offset) this.#pending = null;
    this.#selection = { anchor, focus };
  }

  #render(): void {
    if (!this.#doc) return;
    this.#ui.content(render(this.#doc, this.placeholder));
    this.#placeCaret();
  }

  #placeCaret(): void {
    const { anchor, focus } = this.#selection;
    this.#ui.setSelection({ anchorSlot: anchor.slot, anchorOffset: anchor.offset, focusSlot: focus.slot, focusOffset: focus.offset });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export type { RichMark, RichPoint, RichSelection };
export default RichTextEditor;
