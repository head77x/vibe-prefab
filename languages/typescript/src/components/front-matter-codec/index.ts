// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

export type FrontMatterDocument = Record<string, unknown> & { body: string };

const OPEN = /^---\r?\n/;
const oneLine = (value: string) => value.replace(/\s*[\r\n]+\s*/g, " ").trim();

/**
 * Turns documents into Markdown text with a front matter block and back.
 *
 *   ---
 *   title: Groceries
 *   tags: home, todo
 *   ---
 *
 *   body...
 *
 * Scalar fields are one line of text; list fields are comma-separated. Text without front matter
 * still decodes: the first non-empty line becomes the title field.
 */
export class FrontMatterCodec extends Component {
  /** Front matter fields, in the order they are written. */
  fields: string[] = ["title", "tags", "created"];
  /** Fields that hold lists of words, written comma-separated. */
  listFields: string[] = ["tags"];
  /** Fields that must not be empty when encoding. */
  requiredFields: string[] = ["title"];
  /** Field filled from the first non-empty line (or the key) when the text has no value for it; "" turns this off. */
  titleField = "title";

  encode({ document, reply }: { document: FrontMatterDocument; reply?: Reply }): void {
    const lines = ["---"];
    for (const field of this.fields) {
      const raw = document[field];
      if (this.listFields.includes(field)) {
        const items = Array.isArray(raw) ? raw : [];
        const clean = [...new Set(items.map((item) => oneLine(String(item)).replace(/,/g, "").trim()).filter(Boolean))];
        lines.push(`${field}: ${clean.join(", ")}`);
      } else {
        const value = oneLine(raw === undefined || raw === null ? "" : String(raw));
        if (value === "" && this.requiredFields.includes(field)) {
          return this.reply(reply, { error: `The "${field}" field must not be empty.` });
        }
        lines.push(`${field}: ${value}`);
      }
    }
    lines.push("---", "", document.body ?? "");
    this.reply(reply, { text: lines.join("\n") });
  }

  decode({ entries, reply }: { entries: { key: string; text: string }[]; reply?: Reply }): void {
    this.reply(reply, { documents: entries.map((entry) => this.#decodeOne(entry)) });
  }

  #decodeOne({ key, text }: { key: string; text: string }): Record<string, unknown> {
    const found: Record<string, string> = {};
    let body = text;
    const open = OPEN.exec(text);
    if (open) {
      const rest = text.slice(open[0].length);
      const close = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);
      if (close) {
        for (const line of rest.slice(0, close.index).split(/\r?\n/)) {
          const colon = line.indexOf(":");
          if (colon > 0) found[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
        }
        body = rest.slice(close.index + close[0].length).replace(/^\r?\n/, "");
      }
    }
    const document: Record<string, unknown> = { key };
    for (const field of this.fields) {
      document[field] = this.listFields.includes(field)
        ? [...new Set((found[field] ?? "").split(",").map((s) => s.trim()).filter(Boolean))]
        : (found[field] ?? "");
    }
    if (this.titleField && !document[this.titleField]) {
      const first = body.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
      document[this.titleField] = first.replace(/^#+\s*/, "").trim() || key;
    }
    document.body = body;
    return document;
  }
}

export default FrontMatterCodec;
