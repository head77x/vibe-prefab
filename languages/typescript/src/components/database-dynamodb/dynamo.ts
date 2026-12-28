// SPDX-License-Identifier: Apache-2.0
import type { DatabaseItem, DatabaseKey, DatabaseValue } from "../../interfaces/database.js";

type Attr = { S: string } | { N: string } | { BOOL: boolean } | { NULL: true } | { L: Attr[] } | { M: Record<string, Attr> };

/** Turn a JSON value into a DynamoDB AttributeValue. */
export function marshalValue(value: DatabaseValue): Attr {
  if (value === null) return { NULL: true };
  if (typeof value === "string") return { S: value };
  if (typeof value === "number") return { N: String(value) };
  if (typeof value === "boolean") return { BOOL: value };
  if (Array.isArray(value)) return { L: value.map(marshalValue) };
  return { M: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, marshalValue(item)])) };
}

/** Turn an item into a DynamoDB attribute map. */
export function marshalItem(item: DatabaseItem | DatabaseKey): Record<string, Attr> {
  return Object.fromEntries(Object.entries(item).map(([key, value]) => [key, marshalValue(value as DatabaseValue)]));
}

/** Turn a DynamoDB AttributeValue back into JSON. */
export function unmarshalValue(attr: Attr): DatabaseValue {
  if ("S" in attr) return attr.S;
  if ("N" in attr) {
    const n = Number(attr.N);
    return Number.isFinite(n) && String(n) === attr.N ? n : attr.N;
  }
  if ("BOOL" in attr) return attr.BOOL;
  if ("NULL" in attr) return null;
  if ("L" in attr) return attr.L.map(unmarshalValue);
  return Object.fromEntries(Object.entries(attr.M).map(([key, value]) => [key, unmarshalValue(value)]));
}

/** Turn a DynamoDB attribute map back into an item. */
export function unmarshalItem(item: Record<string, Attr> | undefined): DatabaseItem | null {
  if (!item) return null;
  return Object.fromEntries(Object.entries(item).map(([key, value]) => [key, unmarshalValue(value)]));
}
