// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import {
  cloneDatabaseItem,
  databaseItemError,
  databaseItemId,
  databaseKeyError,
  databasePage,
  databasePageError,
  databaseQueryError,
  databaseSortMatches,
  databaseTable,
  databaseTableError,
  type DatabaseBatchWriteRequest,
  type DatabaseDeleteRequest,
  type DatabaseGetRequest,
  type DatabaseItem,
  type DatabasePutRequest,
  type DatabaseQueryRequest,
  type DatabaseScanRequest,
  type DatabaseTable,
} from "../../interfaces/database.js";

/**
 * A document database that keeps tables in memory. Implements database; for tests and previews.
 *
 * @implements database
 * @tags database, test
 */
export class DatabaseMemory extends Component {
  /** Tables this store accepts: { name, partitionKey, sortKey? }. */
  tables: DatabaseTable[] = [];

  readonly #tables = new Map<string, Map<string, DatabaseItem>>();

  start(): void {
    for (const table of this.tables) if (!this.#tables.has(table.name)) this.#tables.set(table.name, new Map());
  }

  /**
   * Create or overwrite one item.
   * @replies item: DatabaseItem - The stored item.
   */
  put({ table, item, reply }: DatabasePutRequest): void {
    const error = this.#itemError(table, item);
    if (error) return this.reply(reply, { error });
    const stored = cloneDatabaseItem(item);
    this.#store(table).set(databaseItemId(databaseTable(this.tables, table) as DatabaseTable, stored), stored);
    this.reply(reply, { item: cloneDatabaseItem(stored) });
  }

  /**
   * Read one item by its key.
   * @replies item: DatabaseItem | null - The item, or null when none is stored.
   */
  get({ table, key, reply }: DatabaseGetRequest): void {
    const error = this.#keyError(table, key);
    if (error) return this.reply(reply, { error });
    const found = this.#store(table).get(databaseItemId(databaseTable(this.tables, table) as DatabaseTable, key));
    this.reply(reply, { item: found ? cloneDatabaseItem(found) : null });
  }

  /**
   * Remove one item.
   * @replies removed: boolean - True when an item existed.
   */
  delete({ table, key, reply }: DatabaseDeleteRequest): void {
    const error = this.#keyError(table, key);
    if (error) return this.reply(reply, { error });
    this.reply(reply, { removed: this.#store(table).delete(databaseItemId(databaseTable(this.tables, table) as DatabaseTable, key)) });
  }

  /**
   * Read items that share a partition key.
   * @replies items: DatabaseItem[] - Matching items.
   * @replies lastKey: DatabaseKey - Pass as startKey to read the next page.
   */
  query(request: DatabaseQueryRequest): void {
    const table = databaseTable(this.tables, request.table);
    const error = databaseTableError(this.tables, request.table) ?? (table ? databaseQueryError(table, request) : undefined);
    if (error || !table) return this.reply(request.reply, { error: error ?? "Unknown table." });
    const op = request.sortOp ?? (request.sort === undefined ? undefined : "eq");
    const matched = [...this.#store(table.name).values()].filter((item) => {
      if (item[table.partitionKey] !== request.partition && String(item[table.partitionKey]) !== String(request.partition)) return false;
      if (!op || !table.sortKey) return true;
      return databaseSortMatches(item[table.sortKey] as string | number, op, request.sort as string | number, request.sortTo);
    });
    const page = databasePage(table, matched, request.startKey, request.limit, request.forward !== false);
    this.reply(request.reply, { items: page.items.map((item) => cloneDatabaseItem(item)), ...(page.lastKey ? { lastKey: page.lastKey } : {}) });
  }

  /**
   * Read items of a table in key order.
   * @replies items: DatabaseItem[] - Items of this page.
   * @replies lastKey: DatabaseKey - Pass as startKey to read the next page.
   */
  scan({ table, limit, startKey, reply }: DatabaseScanRequest): void {
    const spec = databaseTable(this.tables, table);
    const error = databaseTableError(this.tables, table) ?? (spec ? databasePageError(limit, startKey, spec) : undefined);
    if (error || !spec) return this.reply(reply, { error: error ?? "Unknown table." });
    const page = databasePage(spec, [...this.#store(table).values()], startKey, limit, true);
    this.reply(reply, { items: page.items.map((item) => cloneDatabaseItem(item)), ...(page.lastKey ? { lastKey: page.lastKey } : {}) });
  }

  /**
   * Put and delete several items of one table.
   * @replies written: number - How many items were put.
   * @replies deleted: number - How many items were removed.
   */
  batchWrite({ table, puts = [], deletes = [], reply }: DatabaseBatchWriteRequest): void {
    const spec = databaseTable(this.tables, table);
    const error = databaseTableError(this.tables, table) ?? puts.map((item) => databaseItemError(spec as DatabaseTable, item)).find(Boolean) ?? deletes.map((key) => databaseKeyError(spec as DatabaseTable, key)).find(Boolean);
    if (error || !spec) return this.reply(reply, { error: error ?? "Unknown table." });
    const store = this.#store(table);
    for (const item of puts) store.set(databaseItemId(spec, item), cloneDatabaseItem(item));
    let deleted = 0;
    for (const key of deletes) if (store.delete(databaseItemId(spec, key))) deleted += 1;
    this.reply(reply, { written: puts.length, deleted });
  }

  #store(table: string): Map<string, DatabaseItem> {
    let store = this.#tables.get(table);
    if (!store) {
      store = new Map();
      this.#tables.set(table, store);
    }
    return store;
  }

  #itemError(table: string, item: unknown): string | undefined {
    const spec = databaseTable(this.tables, table);
    return databaseTableError(this.tables, table) ?? (spec ? databaseItemError(spec, item) : undefined);
  }

  #keyError(table: string, key: unknown): string | undefined {
    const spec = databaseTable(this.tables, table);
    return databaseTableError(this.tables, table) ?? (spec ? databaseKeyError(spec, key) : undefined);
  }
}

export default DatabaseMemory;
