// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";
import {
  caret,
  clampPoint,
  clampSelection,
  deleteBackward,
  deleteForward,
  editTable,
  emptyDocument,
  formatRange,
  insertTable,
  insertText,
  listSlots,
  marksAt,
  normalizeDocument,
  patchMarks,
  plainText,
  rangeHasMark,
  rangeOf,
  renderDocument,
  type RichDocument,
  type RichImage,
  type RichMark,
  type RichMedia,
  type RichPageSetup,
  type RichPart,
  type RichPoint,
  type RichRel,
  type RichSelection,
  type RichStory,
  sanitizeMarks,
  setBlockType,
  slotRuns,
  splitBlock,
} from "./model.js";

/**
 * A block and inline rich-text editor: paragraphs, headings, bulleted and numbered lists, and tables.
 * Runs carry font, size, bold, italic, underline, strike, color, and background. The document can
 * also carry inline images, table cell merges, borders, headers, footers, and page setup. The document is the
 * source of truth, so ui-dom and ui-memory draw the same tree and undo restores the same snapshot.
 * In the browser, compositionstart, compositionupdate, and compositionend commit IME text (Korean and
 * others) once, instead of letting the provisional syllables become extra characters.
 *
 * @tags ui, control, text
 */
export class RichTextEditor extends Component {
  /** Document shown at start. After that, change it with setDocument. */
  value: RichDocument = emptyDocument();
  /** Grey text shown while the document is a single empty paragraph. */
  placeholder = "";
  /** When true, typing, formatting, and undo are refused. setDocument still loads a snapshot. */
  readOnly = false;
  /** How many edits undo remembers. 0 turns undo off. */
  historyLimit = 100;
  /** Sent when the document changes: { sender, document, text, selection }. */
  onChange: Handler | null = null;
  /** The ui that draws the editor. */
  ui: Address = { thing: "ui", component: "ui" };

  #doc: RichDocument = emptyDocument();
  #selection: RichSelection = caret(0, 0);
  #history: { doc: RichDocument; selection: RichSelection }[] = [];
  #future: { doc: RichDocument; selection: RichSelection }[] = [];
  /** Marks for the next insert when the caret is collapsed. */
  #pending: RichMark | null = null;
  #composing = false;
  /** Text just committed by compositionend, so a following insertText does not add it again. */
  #skipInsert: string | null = null;

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#doc = normalizeDocument(this.value) ?? emptyDocument();
    this.value = structuredClone(this.#doc);
    this.#selection = caret(0, 0);
    const attrs: Record<string, string> = { class: "pc-rich-text", contenteditable: this.readOnly ? "false" : "true", role: "textbox", "aria-multiline": "true", spellcheck: "true" };
    if (this.placeholder) attrs["aria-placeholder"] = this.placeholder;
    this.#ui.mount("div", attrs);
    const me = this.#me();
    this.#ui.listen("beforeinput", me, "uiEvent", { preserveComposition: true });
    for (const event of ["compositionstart", "compositionupdate", "compositionend", "pointerup", "keyup"]) this.#ui.listen(event, me, "uiEvent");
    this.#render();
  }

  /**
   * Replace the document and clear undo.
   * @replies document: RichDocument - The document now shown.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  setDocument({ document, reply }: { document: RichDocument; reply?: Reply }): void {
    const next = normalizeDocument(document);
    if (!next) return this.reply(reply, { error: "The document is not a rich-text snapshot." });
    this.#doc = next;
    this.#selection = caret(0, 0);
    this.#pending = null;
    this.#history = [];
    this.#future = [];
    this.value = structuredClone(this.#doc);
    this.#render();
    this.#answer(reply);
  }

  /**
   * Answer the document and its plain text.
   * @replies document: RichDocument - The blocks and runs.
   * @replies text: string - Plain text, with a newline between slots.
   * @replies selection: RichSelection - The caret or range.
   */
  getDocument({ reply }: { reply?: Reply }): void {
    this.#answer(reply);
  }

  /**
   * Answer the caret or range.
   * @replies anchor: RichPoint - Where the selection starts.
   * @replies focus: RichPoint - Where the selection ends (the caret when they match).
   */
  getSelection({ reply }: { reply?: Reply }): void {
    this.reply(reply, { anchor: { ...this.#selection.anchor }, focus: { ...this.#selection.focus } });
  }

  /**
   * Move the caret or range. focus defaults to anchor.
   * @replies anchor: RichPoint - The anchor after clamping.
   * @replies focus: RichPoint - The focus after clamping.
   */
  setSelection({ anchor, focus, reply }: { anchor: RichPoint; focus?: RichPoint; reply?: Reply }): void {
    this.#selection = clampSelection(this.#doc, { anchor, focus: focus ?? anchor });
    this.#pending = null;
    if (!this.#composing) this.#placeCaret();
    this.reply(reply, { anchor: { ...this.#selection.anchor }, focus: { ...this.#selection.focus } });
  }

  /**
   * Insert text at the selection (a range is replaced). A newline splits a paragraph, heading, or list item.
   * @replies document: RichDocument - The document after the edit.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  insertText({ text, reply }: { text: string; reply?: Reply }): void {
    if (!this.#writable(reply)) return;
    const marks = this.#pending;
    this.#pending = null;
    this.#commit(() => {
      text.split(/\r?\n/).forEach((part, index) => {
        if (index > 0) this.#selection = splitBlock(this.#doc, this.#selection);
        if (part) this.#selection = insertText(this.#doc, this.#selection, part, marks);
      });
    });
    this.#answer(reply);
  }

  /**
   * Delete the selection, or one character when it is a caret. direction is "backward" (Backspace) or "forward" (Delete).
   * @replies document: RichDocument - The document after the edit.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  deleteText({ direction = "backward", reply }: { direction?: "backward" | "forward"; reply?: Reply }): void {
    if (!this.#writable(reply)) return;
    this.#pending = null;
    this.#commit(() => {
      this.#selection = direction === "forward" ? deleteForward(this.#doc, this.#selection) : deleteBackward(this.#doc, this.#selection);
    });
    this.#answer(reply);
  }

  /**
   * Apply inline marks to the selection. A collapsed caret remembers them for the next insert.
   * An empty string clears color, background, or fontFamily; fontSize 0 clears the size.
   * @replies document: RichDocument - The document after the edit.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  applyFormat({ reply, ...patch }: { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; background?: string; fontFamily?: string; fontSize?: number; reply?: Reply }): void {
    if (!this.#writable(reply)) return;
    const clean = this.#formatPatch(patch);
    if (rangeOf(this.#selection).collapsed) {
      this.#pending = patchMarks(this.#pending ?? this.#marksHere(), clean);
      return this.#answer(reply);
    }
    this.#pending = null;
    this.#commit(() => formatRange(this.#doc, this.#selection, (marks) => patchMarks(marks, clean)));
    this.#answer(reply);
  }

  /**
   * Turn bold, italic, underline, or strike on or off for the selection (or for the next insert).
   * @replies document: RichDocument - The document after the edit.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  toggleFormat({ mark, reply }: { mark: "bold" | "italic" | "underline" | "strike"; reply?: Reply }): void {
    if (!this.#writable(reply)) return;
    if (mark !== "bold" && mark !== "italic" && mark !== "underline" && mark !== "strike") return this.reply(reply, { error: "The mark is not an inline toggle." });
    if (rangeOf(this.#selection).collapsed) {
      const base = { ...(this.#pending ?? this.#marksHere()) };
      if (base[mark]) delete base[mark];
      else base[mark] = true;
      this.#pending = base;
      return this.#answer(reply);
    }
    const enable = !rangeHasMark(this.#doc, this.#selection, mark);
    this.#pending = null;
    this.#commit(() => formatRange(this.#doc, this.#selection, (marks) => patchMarks(marks, { [mark]: enable })));
    this.#answer(reply);
  }

  /**
   * Make the selected blocks paragraphs, headings (level 1 to 6), or a list (ordered true is numbered).
   * @replies document: RichDocument - The document after the edit.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  setBlock({ type, level, ordered, reply }: { type: "paragraph" | "heading" | "list"; level?: number; ordered?: boolean; reply?: Reply }): void {
    if (!this.#writable(reply)) return;
    if (type !== "paragraph" && type !== "heading" && type !== "list") return this.reply(reply, { error: "The block type is not supported." });
    let converted = false;
    this.#commit(() => {
      converted = setBlockType(this.#doc, this.#selection, type, { level, ordered });
    });
    if (!converted) return this.reply(reply, { error: "A table is not a text block." });
    this.#answer(reply);
  }

  /**
   * Insert a table after the current block (or in place of an empty paragraph). rows and columns default to 2.
   * @replies document: RichDocument - The document after the edit.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  insertTable({ rows = 2, columns = 2, reply }: { rows?: number; columns?: number; reply?: Reply }): void {
    if (!this.#writable(reply)) return;
    this.#pending = null;
    this.#commit(() => {
      this.#selection = insertTable(this.#doc, this.#selection, rows, columns);
    });
    this.#answer(reply);
  }

  /**
   * Insert or delete a row or column of the table that holds the caret. index defaults to just after the caret (insert) or the caret's own row or column (delete).
   * @replies document: RichDocument - The document after the edit.
   * @replies text: string - Its plain text.
   * @replies error: string - Why it was rejected.
   */
  editTable({ op, index, reply }: { op: "insertRow" | "deleteRow" | "insertColumn" | "deleteColumn"; index?: number; reply?: Reply }): void {
    if (!this.#writable(reply)) return;
    let error = "";
    this.#commit(() => {
      const result = editTable(this.#doc, this.#selection, op, index);
      error = result.error ?? "";
    });
    if (error) return this.reply(reply, { error });
    this.#answer(reply);
  }

  /**
   * Restore the previous document.
   * @replies document: RichDocument - The restored document.
   * @replies text: string - Its plain text.
   * @replies error: string - Nothing to undo.
   */
  undo({ reply }: { reply?: Reply } = {}): void {
    if (!this.#writable(reply)) return;
    const prev = this.#history.pop();
    if (!prev) return this.reply(reply, { error: "Nothing to undo." });
    if (this.historyLimit > 0) this.#future.push(this.#snap());
    this.#restore(prev);
    this.#answer(reply);
  }

  /**
   * Reapply an edit that was undone.
   * @replies document: RichDocument - The restored document.
   * @replies text: string - Its plain text.
   * @replies error: string - Nothing to redo.
   */
  redo({ reply }: { reply?: Reply } = {}): void {
    if (!this.#writable(reply)) return;
    const next = this.#future.pop();
    if (!next) return this.reply(reply, { error: "Nothing to redo." });
    if (this.historyLimit > 0) this.#history.push(this.#snap());
    this.#restore(next);
    this.#answer(reply);
  }

  /** Switch read-only (the document stays; typing and undo stop). */
  setReadOnly({ readOnly }: { readOnly: boolean }): void {
    this.readOnly = readOnly;
    this.#ui.attrs({ contenteditable: readOnly ? "false" : "true", "aria-readonly": readOnly ? "true" : null });
  }

  /** From the ui: typing, IME composition, and caret moves. */
  uiEvent(event: UiEvent): void {
    if (event.event === "compositionstart") {
      this.#selectFrom(event.data);
      this.#composing = true;
      return;
    }
    if (event.event === "compositionupdate") return;
    if (event.event === "compositionend") {
      this.#composing = false;
      const text = event.value ?? "";
      this.#skipInsert = text;
      if (!this.readOnly && text) this.insertText({ text });
      else this.#render();
      return;
    }
    if (event.event === "beforeinput") {
      if (this.#composing || this.readOnly) return;
      this.#selectFrom(event.data);
      const kind = event.inputType;
      if (kind === "insertText") {
        if (this.#skipInsert !== null && event.value === this.#skipInsert) {
          this.#skipInsert = null;
          return;
        }
        this.#skipInsert = null;
        if (event.value) this.insertText({ text: event.value });
        return;
      }
      this.#skipInsert = null;
      if (kind === "deleteContentBackward") this.deleteText({ direction: "backward" });
      else if (kind === "deleteContentForward") this.deleteText({ direction: "forward" });
      else if (kind === "insertParagraph" || kind === "insertLineBreak") this.insertText({ text: "\n" });
      else if (kind === "historyUndo") this.undo();
      else if (kind === "historyRedo") this.redo();
      return;
    }
    if ((event.event === "pointerup" || event.event === "keyup") && !this.#composing) this.#selectFrom(event.data);
  }

  #writable(reply: Reply | undefined): boolean {
    if (!this.readOnly) return true;
    this.reply(reply, { error: "The editor is read-only." });
    return false;
  }

  #marksHere(): RichMark {
    const point = rangeOf(this.#selection).start;
    const slot = listSlots(this.#doc)[point.slot];
    return slot ? marksAt(slotRuns(this.#doc, slot), point.offset) : {};
  }

  #formatPatch(patch: { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; background?: string; fontFamily?: string; fontSize?: number }): RichMark {
    const next: RichMark = {};
    if (typeof patch.bold === "boolean") next.bold = patch.bold;
    if (typeof patch.italic === "boolean") next.italic = patch.italic;
    if (typeof patch.underline === "boolean") next.underline = patch.underline;
    if (typeof patch.strike === "boolean") next.strike = patch.strike;
    if (patch.color !== undefined) {
      if (patch.color === "") next.color = "";
      else {
        const color = sanitizeMarks({ color: patch.color }).color;
        if (color) next.color = color;
      }
    }
    if (patch.background !== undefined) {
      if (patch.background === "") next.background = "";
      else {
        const background = sanitizeMarks({ background: patch.background }).background;
        if (background) next.background = background;
      }
    }
    if (patch.fontFamily !== undefined) {
      if (patch.fontFamily === "") next.fontFamily = "";
      else {
        const fontFamily = sanitizeMarks({ fontFamily: patch.fontFamily }).fontFamily;
        if (fontFamily) next.fontFamily = fontFamily;
      }
    }
    if (patch.fontSize !== undefined) {
      if (patch.fontSize === 0) next.fontSize = 0;
      else {
        const fontSize = sanitizeMarks({ fontSize: patch.fontSize }).fontSize;
        if (fontSize) next.fontSize = fontSize;
      }
    }
    return next;
  }

  #commit(edit: () => void): void {
    const before = this.#snap();
    edit();
    this.#selection = clampSelection(this.#doc, this.#selection);
    const after = this.#snap();
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    if (this.historyLimit > 0) {
      this.#history.push(before);
      while (this.#history.length > this.historyLimit) this.#history.shift();
    }
    this.#future = [];
    this.#publish();
  }

  #restore(snap: { doc: RichDocument; selection: RichSelection }): void {
    this.#doc = snap.doc;
    this.#selection = clampSelection(this.#doc, snap.selection);
    this.#pending = null;
    this.#publish();
  }

  #publish(): void {
    this.value = structuredClone(this.#doc);
    this.#render();
    fire((to, action, payload) => this.send(to, action, payload), this.onChange, "onChange", {
      sender: this.thingId,
      document: structuredClone(this.#doc),
      text: plainText(this.#doc),
      selection: { anchor: { ...this.#selection.anchor }, focus: { ...this.#selection.focus } },
    });
  }

  #answer(reply: Reply | undefined): void {
    this.reply(reply, { document: structuredClone(this.#doc), text: plainText(this.#doc), selection: { anchor: { ...this.#selection.anchor }, focus: { ...this.#selection.focus } } });
  }

  #snap(): { doc: RichDocument; selection: RichSelection } {
    return { doc: structuredClone(this.#doc), selection: { anchor: { ...this.#selection.anchor }, focus: { ...this.#selection.focus } } };
  }

  #selectFrom(data: Record<string, string> | undefined): void {
    if (!data || data.slot === undefined || data.offset === undefined) return;
    const anchor = clampPoint(this.#doc, { slot: Number(data.slot), offset: Number(data.offset) });
    const focus = clampPoint(this.#doc, { slot: Number(data.endSlot ?? data.slot), offset: Number(data.endOffset ?? data.offset) });
    const moved = anchor.slot !== this.#selection.anchor.slot || anchor.offset !== this.#selection.anchor.offset || focus.slot !== this.#selection.focus.slot || focus.offset !== this.#selection.focus.offset;
    this.#selection = { anchor, focus };
    if (moved) this.#pending = null;
  }

  #render(): void {
    if (this.#composing) return;
    const placeholder = this.placeholder && plainText(this.#doc) === "" ? this.placeholder : "";
    this.#ui.content(renderDocument(this.#doc, placeholder));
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

export type { RichDocument, RichImage, RichMark, RichMedia, RichPageSetup, RichPart, RichPoint, RichRel, RichSelection, RichStory };
export default RichTextEditor;
