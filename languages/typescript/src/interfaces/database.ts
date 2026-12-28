// SPDX-License-Identifier: Apache-2.0
import type { Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * database: a document store of named tables. Each table has a partition key and an optional sort key.
 * Components that implement it (memory, DynamoDB) are interchangeable: a Thing addresses "its database"
 * by component key, never by class.
 *
 * put writes one item (the key attributes must be present). get and delete address one item by its key.
 * query reads items that share a partition key, optionally narrowed by the sort key. scan reads a table.
 * batchWrite puts and deletes several items. Pages continue with the lastKey a previous answer returned.
 *
 * Every answer goes to the request's Reply. When something goes wrong (an unknown table, a missing key
 * attribute, an I/O error), the answer carries `error: string` instead of the result.
 */

export type DatabaseValue = string | number | boolean | null | DatabaseValue[] | { [key: string]: DatabaseValue };
export type DatabaseItem = Record<string, DatabaseValue>;
export type DatabaseKey = Record<string, string | number>;
export type DatabaseTable = { name: string; partitionKey: string; sortKey?: string };
export type DatabaseSortOp = "eq" | "lt" | "le" | "gt" | "ge" | "begins_with" | "between";

export type DatabasePutRequest = { table: string; item: DatabaseItem; reply?: Reply };
export type DatabaseGetRequest = { table: string; key: DatabaseKey; reply?: Reply };
export type DatabaseDeleteRequest = { table: string; key: DatabaseKey; reply?: Reply };
export type DatabaseQueryRequest = {
  table: string;
  partition: string | number;
  sort?: string | number;
  sortTo?: string | number;
  sortOp?: DatabaseSortOp;
  limit?: number;
  startKey?: DatabaseKey;
  forward?: boolean;
  reply?: Reply;
};
export type DatabaseScanRequest = { table: string; limit?: number; startKey?: DatabaseKey; reply?: Reply };
export type DatabaseBatchWriteRequest = { table: string; puts?: DatabaseItem[]; deletes?: DatabaseKey[]; reply?: Reply };

export const DATABASE_SORT_OPS: DatabaseSortOp[] = ["eq", "lt", "le", "gt", "ge", "begins_with", "between"];

/** The table of that name, or undefined. */
export function databaseTable(tables: DatabaseTable[], name: unknown): DatabaseTable | undefined {
  return typeof name === "string" ? tables.find((table) => table.name === name) : undefined;
}

/** A message when `name` is not a declared table. */
export function databaseTableError(tables: DatabaseTable[], name: unknown): string | undefined {
  return databaseTable(tables, name) ? undefined : `Unknown table ${JSON.stringify(name)}.`;
}

function keyPart(value: unknown): value is string | number {
  return typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
}

/** A message when `key` does not name one item of `table`. */
export function databaseKeyError(table: DatabaseTable, key: unknown): string | undefined {
  if (!key || typeof key !== "object" || Array.isArray(key)) return "key must be an object of key attributes.";
  const record = key as Record<string, unknown>;
  if (!keyPart(record[table.partitionKey])) return `key.${table.partitionKey} must be a string or a finite number.`;
  if (table.sortKey && !keyPart(record[table.sortKey])) return `key.${table.sortKey} must be a string or a finite number.`;
  return undefined;
}

/** A message when `item` cannot be stored in `table`. */
export function databaseItemError(table: DatabaseTable, item: unknown): string | undefined {
  if (!item || typeof item !== "object" || Array.isArray(item)) return "item must be an object.";
  return databaseKeyError(table, item);
}

/** A message when a query's sort condition cannot be used on `table`. */
export function databaseQueryError(table: DatabaseTable, request: DatabaseQueryRequest): string | undefined {
  if (!keyPart(request.partition)) return "partition must be a string or a finite number.";
  if (request.limit !== undefined && (!Number.isInteger(request.limit) || request.limit < 1)) return "limit must be a whole number, 1 or more.";
  if (request.startKey) {
    const error = databaseKeyError(table, request.startKey);
    if (error) return error;
  }
  if (request.sortOp === undefined && request.sort === undefined && request.sortTo === undefined) return undefined;
  if (!table.sortKey) return `Table ${JSON.stringify(table.name)} has no sort key.`;
  const op = request.sortOp ?? "eq";
  if (!DATABASE_SORT_OPS.includes(op)) return `sortOp must be one of ${DATABASE_SORT_OPS.join(", ")}.`;
  if (!keyPart(request.sort)) return "sort must be a string or a finite number.";
  if (op === "between" && !keyPart(request.sortTo)) return "sortTo must be a string or a finite number when sortOp is between.";
  if (op === "begins_with" && typeof request.sort !== "string") return "begins_with needs a string sort value.";
  return undefined;
}

/** A message when a scan or page limit is not valid. */
export function databasePageError(limit: unknown, startKey: unknown, table: DatabaseTable): string | undefined {
  if (limit !== undefined && (!Number.isInteger(limit) || (limit as number) < 1)) return "limit must be a whole number, 1 or more.";
  if (startKey !== undefined) return databaseKeyError(table, startKey);
  return undefined;
}

/** Stable id of one item inside a table. */
export function databaseItemId(table: DatabaseTable, item: DatabaseItem | DatabaseKey): string {
  const partition = String(item[table.partitionKey]);
  return table.sortKey ? `${partition}\0${String(item[table.sortKey])}` : partition;
}

/** Compare two key attribute values of the same kind. */
export function compareDatabaseKey(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

/** Whether `value` matches the sort condition. */
export function databaseSortMatches(value: string | number, op: DatabaseSortOp, sort: string | number, sortTo?: string | number): boolean {
  if (op === "begins_with") return String(value).startsWith(String(sort));
  if (op === "between") return compareDatabaseKey(value, sort) >= 0 && compareDatabaseKey(value, sortTo as string | number) <= 0;
  const order = compareDatabaseKey(value, sort);
  if (op === "eq") return order === 0;
  if (op === "lt") return order < 0;
  if (op === "le") return order <= 0;
  if (op === "gt") return order > 0;
  return order >= 0;
}

/** Items of one table in key order, after an optional start key. */
export function databaseOrdered(table: DatabaseTable, items: DatabaseItem[], forward = true): DatabaseItem[] {
  const sorted = [...items].sort((a, b) => {
    const partition = compareDatabaseKey(a[table.partitionKey] as string | number, b[table.partitionKey] as string | number);
    if (partition !== 0 || !table.sortKey) return partition;
    return compareDatabaseKey(a[table.sortKey] as string | number, b[table.sortKey] as string | number);
  });
  return forward ? sorted : sorted.reverse();
}

/** The page of `items` after `startKey`, at most `limit` long. */
export function databasePage(table: DatabaseTable, items: DatabaseItem[], startKey: DatabaseKey | undefined, limit: number | undefined, forward = true): { items: DatabaseItem[]; lastKey?: DatabaseKey } {
  const ordered = databaseOrdered(table, items, forward);
  let start = 0;
  if (startKey) {
    const id = databaseItemId(table, startKey);
    const index = ordered.findIndex((item) => databaseItemId(table, item) === id);
    start = index < 0 ? ordered.length : index + 1;
  }
  const size = limit ?? ordered.length;
  const page = ordered.slice(start, start + size);
  const last = page[page.length - 1];
  const more = start + page.length < ordered.length;
  if (!more || !last) return { items: page };
  const lastKey: DatabaseKey = { [table.partitionKey]: last[table.partitionKey] as string | number };
  if (table.sortKey) lastKey[table.sortKey] = last[table.sortKey] as string | number;
  return { items: page, lastKey };
}

/** A deep copy of a JSON item, so stored items are not shared with the caller. */
export function cloneDatabaseItem<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const reply = { type: "Reply", description: "Where to send the answer." };
const error = { type: "string", description: "Set instead of the result when the request failed." };

export const databaseInterface: InterfaceDefinition = {
  name: "database",
  description:
    "A document store of named tables. Each table has a partition key and an optional sort key. Failed requests answer with { error }.",
  actions: {
    put: {
      description: "Create or overwrite one item. The item must carry the table's key attributes.",
      payload: {
        table: { type: "string", description: "Table name.", required: true },
        item: { type: "DatabaseItem", description: "The item to store.", required: true },
        reply,
      },
      replies: { item: { type: "DatabaseItem", description: "The stored item." }, error },
    },
    get: {
      description: "Read one item by its key. A missing item answers item: null.",
      payload: {
        table: { type: "string", description: "Table name.", required: true },
        key: { type: "DatabaseKey", description: "The item's key attributes.", required: true },
        reply: { ...reply, required: true },
      },
      replies: { item: { type: "DatabaseItem | null", description: "The item, or null when none is stored." }, error },
    },
    delete: {
      description: "Remove one item. Removing a missing item is not an error.",
      payload: {
        table: { type: "string", description: "Table name.", required: true },
        key: { type: "DatabaseKey", description: "The item's key attributes.", required: true },
        reply,
      },
      replies: { removed: { type: "boolean", description: "True when an item existed." }, error },
    },
    query: {
      description: "Read items that share a partition key, optionally narrowed by the sort key.",
      payload: {
        table: { type: "string", description: "Table name.", required: true },
        partition: { type: "string | number", description: "Partition key value.", required: true },
        sort: { type: "string | number", description: "Sort key value, prefix, or range start." },
        sortTo: { type: "string | number", description: "Range end when sortOp is between." },
        sortOp: { type: "DatabaseSortOp", description: "eq, lt, le, gt, ge, begins_with, or between. Default eq when sort is set." },
        limit: { type: "number", description: "Most items to answer." },
        startKey: { type: "DatabaseKey", description: "Continue after this key (the lastKey of the previous page)." },
        forward: { type: "boolean", description: "Sort-key order. Default true; false reads newest first.", default: true },
        reply: { ...reply, required: true },
      },
      replies: {
        items: { type: "DatabaseItem[]", description: "Matching items." },
        lastKey: { type: "DatabaseKey", description: "Pass as startKey to read the next page. Absent on the last page." },
        error,
      },
    },
    scan: {
      description: "Read items of a table. Order is not part of the contract.",
      payload: {
        table: { type: "string", description: "Table name.", required: true },
        limit: { type: "number", description: "Most items to answer." },
        startKey: { type: "DatabaseKey", description: "Continue after this key." },
        reply: { ...reply, required: true },
      },
      replies: {
        items: { type: "DatabaseItem[]", description: "Items of this page." },
        lastKey: { type: "DatabaseKey", description: "Pass as startKey to read the next page. Absent on the last page." },
        error,
      },
    },
    batchWrite: {
      description: "Put and delete several items of one table.",
      payload: {
        table: { type: "string", description: "Table name.", required: true },
        puts: { type: "DatabaseItem[]", description: "Items to write." },
        deletes: { type: "DatabaseKey[]", description: "Keys to remove." },
        reply,
      },
      replies: { written: { type: "number", description: "How many items were put." }, deleted: { type: "number", description: "How many items were removed." }, error },
    },
  },
};
