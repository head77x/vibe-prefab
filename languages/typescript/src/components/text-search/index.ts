// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

type Item = Record<string, unknown>;

/** Filters records by search words and a tag, then sorts them. Works on any list of plain objects. */
export class TextSearch extends Component {
  /** Fields searched for the words (strings, or lists of strings). */
  textFields: string[] = ["title", "body", "tags"];
  /** Field holding the list of tags that `tag` must match. */
  tagField = "tags";
  /** Field to sort by; "" keeps the input order. */
  sortField = "created";
  /** Sort from high to low. */
  descending = true;
  /** Field that breaks ties in the sort. */
  tieField = "key";

  search({ items, query = "", tag = "", reply }: { items: Item[]; query?: string; tag?: string; reply?: Reply }): void {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const wanted = tag.trim().toLowerCase();
    const text = (item: Item) =>
      this.textFields
        .flatMap((field) => (Array.isArray(item[field]) ? (item[field] as unknown[]) : [item[field]]))
        .filter((v) => v !== undefined && v !== null)
        .join("\n")
        .toLowerCase();
    const found = items
      .filter((item) => wanted === "" || (Array.isArray(item[this.tagField]) && (item[this.tagField] as unknown[]).some((t) => String(t).toLowerCase() === wanted)))
      .filter((item) => words.length === 0 || words.every((word) => text(item).includes(word)));
    if (this.sortField) {
      const direction = this.descending ? -1 : 1;
      const key = (item: Item, field: string) => String(item[field] ?? "");
      found.sort((a, b) => direction * (key(a, this.sortField).localeCompare(key(b, this.sortField)) || key(a, this.tieField).localeCompare(key(b, this.tieField))));
    }
    this.reply(reply, { items: found });
  }
}

export default TextSearch;
