// SPDX-License-Identifier: Apache-2.0
import type { Reply } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * storage: a flat key -> bytes store. Components that implement it (memory, fs, IndexedDB, OPFS)
 * are interchangeable: a Thing addresses "its storage" by component key, never by class.
 *
 * read and write treat an entry as UTF-8 text; writeBytes, readBytes, stat, and blob treat the same entry
 * as bytes, so large binary files (game resources) can be written piece by piece (append) and read back
 * in ranges without holding them whole in memory. blob answers a Blob that reads from the store itself
 * where the platform allows (a file on disk, OPFS), which a page can turn into an object URL. space says how
 * many more bytes the store can take, and persist asks that what it holds is not cleared to free space.
 *
 * Every answer goes to the request's Reply. When something goes wrong (an invalid key,
 * a missing entry for readBytes or blob, an I/O error), the answer carries `error: string` instead of the result,
 * and `full: true` beside it when a write failed because there is no room left.
 */

export type StorageEntry = { key: string; text: string };
export type StorageStat = { key: string; size: number };

export type StorageListRequest = { prefix?: string; reply?: Reply };
export type StorageReadRequest = { keys: string[]; reply?: Reply };
export type StorageWriteRequest = { key: string; text: string; reply?: Reply };
export type StorageRemoveRequest = { key: string; reply?: Reply };
export type StorageWriteBytesRequest = { key: string; bytes: Uint8Array; append?: boolean; reply?: Reply };
export type StorageReadBytesRequest = { key: string; offset?: number; length?: number; reply?: Reply };
export type StorageStatRequest = { keys: string[]; reply?: Reply };
export type StorageBlobRequest = { key: string; type?: string; reply?: Reply };
export type StorageSpaceRequest = { reply?: Reply };

/** The parts of the browser's StorageManager (navigator.storage) that space and persist use. */
export type BrowserStorageManager = { estimate?(): Promise<{ usage?: number; quota?: number }>; persist?(): Promise<boolean>; persisted?(): Promise<boolean> };

/** The browser's StorageManager: the one given, or navigator.storage, or null outside a browser. */
export function browserStorage(given: BrowserStorageManager | null): BrowserStorageManager | null {
  return given ?? (globalThis as unknown as { navigator?: { storage?: BrowserStorageManager } }).navigator?.storage ?? null;
}

/** space for browser stores: the site's quota minus its usage, and whether it is persistent. */
export async function browserSpace(manager: BrowserStorageManager | null): Promise<{ available: number | null; persisted: boolean }> {
  const estimate = manager?.estimate ? await manager.estimate() : undefined;
  const available = typeof estimate?.quota === "number" ? Math.max(0, estimate.quota - (estimate.usage ?? 0)) : null;
  return { available, persisted: manager?.persisted ? await manager.persisted() : false };
}

/** persist for browser stores: ask the browser to keep the site's data under storage pressure. */
export async function browserPersist(manager: BrowserStorageManager | null): Promise<{ persisted: boolean }> {
  return { persisted: manager?.persist ? await manager.persist() : false };
}

/**
 * The answer to a request that failed: { error }, and full: true when it failed because there is no room left
 * (the site's quota, or the disk), so a program can tell its user to free space instead of trying again.
 */
export function storageFailure(failure: unknown): { error: string; full?: true } {
  const { name, code, message } = (failure ?? {}) as { name?: unknown; code?: unknown; message?: unknown };
  const error = typeof message === "string" && message ? message : typeof name === "string" && name !== "Error" ? name : String(failure);
  return name === "QuotaExceededError" || code === "ENOSPC" || code === "EDQUOT" ? { error, full: true } : { error };
}

export const utf8Encoder = new TextEncoder();
export const utf8Decoder = new TextDecoder();

/** A message for a readBytes or blob request whose entry does not exist. */
export function storageMissing(key: string): string {
  return `No storage entry ${JSON.stringify(key)}.`;
}

/** What is wrong with a writeBytes payload, or undefined when it is valid. */
export function storageBytesError(key: unknown, bytes: unknown): string | undefined {
  return storageKeyError(key) ?? (bytes instanceof Uint8Array ? undefined : "bytes must be a Uint8Array.");
}

/** What is wrong with a readBytes range, or undefined when it is valid. */
export function storageRangeError(offset: unknown, length: unknown): string | undefined {
  if (!Number.isInteger(offset) || (offset as number) < 0) return "offset must be a whole number of bytes, 0 or more.";
  if (length !== undefined && (!Number.isInteger(length) || (length as number) < 0)) return "length must be a whole number of bytes, 0 or more.";
  return undefined;
}

/** The [start, end) byte range a readBytes request covers in an entry of `size` bytes. */
export function storageRange(size: number, offset: number, length?: number): [number, number] {
  const start = Math.min(offset, size);
  return [start, length === undefined ? size : Math.min(size, start + length)];
}

export const STORAGE_KEY_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/;

/** A message describing why `key` is not a valid storage key, or undefined when it is valid. */
export function storageKeyError(key: unknown): string | undefined {
  return typeof key === "string" && STORAGE_KEY_PATTERN.test(key)
    ? undefined
    : `Invalid storage key ${JSON.stringify(key)}. Use 1-200 characters of A-Z, a-z, 0-9, ".", "_" or "-", not starting with ".".`;
}

const reply = { type: "Reply", description: "Where to send the answer." };
const error = { type: "string", description: "Set instead of the result when the request failed." };
const full = { type: "boolean", description: "True beside error when there is no room left." };

export const storageInterface: InterfaceDefinition = {
  name: "storage",
  description:
    "A flat key -> bytes store; read and write treat an entry as UTF-8 text. Keys are 1-200 characters of A-Z, a-z, 0-9, '.', '_' or '-', not starting with '.'. Failed requests answer with { error }.",
  actions: {
    list: {
      description: "List stored keys in ascending order, optionally only those starting with a prefix.",
      payload: { prefix: { type: "string", description: "Only keys that start with this.", default: "" }, reply: { ...reply, required: true } },
      replies: { keys: { type: "string[]", description: "Stored keys in ascending order." }, error },
    },
    read: {
      description: "Read several keys at once. Missing keys are left out.",
      payload: { keys: { type: "string[]", description: "Keys to read.", required: true }, reply: { ...reply, required: true } },
      replies: { entries: { type: "StorageEntry[]", description: "Found { key, text } entries, in the requested order." }, error },
    },
    write: {
      description: "Create or overwrite one entry.",
      payload: {
        key: { type: "string", description: "Key to write.", required: true },
        text: { type: "string", description: "Text to store.", required: true },
        reply,
      },
      replies: { key: { type: "string", description: "The written key." }, error, full },
    },
    remove: {
      description: "Remove one entry. Removing a missing key is not an error.",
      payload: { key: { type: "string", description: "Key to remove.", required: true }, reply },
      replies: { removed: { type: "boolean", description: "True when an entry existed." }, error },
    },
    writeBytes: {
      description: "Write bytes to one entry: replace it, or with append add them to its end (a missing entry starts empty).",
      payload: {
        key: { type: "string", description: "Key to write.", required: true },
        bytes: { type: "Uint8Array", description: "Bytes to store.", required: true },
        append: { type: "boolean", description: "Add to the end instead of replacing.", default: false },
        reply,
      },
      replies: { key: { type: "string", description: "The written key." }, size: { type: "number", description: "The entry's size in bytes after the write." }, error, full },
    },
    readBytes: {
      description: "Read a range of an entry's bytes. A range past the end is cut short. A missing entry answers { error }.",
      payload: {
        key: { type: "string", description: "Key to read.", required: true },
        offset: { type: "number", description: "First byte.", default: 0 },
        length: { type: "number", description: "How many bytes; by default the rest." },
        reply: { ...reply, required: true },
      },
      replies: { bytes: { type: "Uint8Array", description: "The bytes read." }, size: { type: "number", description: "The whole entry's size in bytes." }, error },
    },
    stat: {
      description: "The size in bytes of several entries. Missing keys are left out.",
      payload: { keys: { type: "string[]", description: "Keys to look up.", required: true }, reply: { ...reply, required: true } },
      replies: { entries: { type: "StorageStat[]", description: "Found { key, size } entries, in the requested order." }, error },
    },
    blob: {
      description: "The whole entry as a Blob, read from the store itself where the platform allows (for object URLs). A missing entry answers { error }.",
      payload: {
        key: { type: "string", description: "Key to read.", required: true },
        type: { type: "string", description: "MIME type for the Blob.", default: "" },
        reply: { ...reply, required: true },
      },
      replies: { blob: { type: "Blob", description: "The entry's bytes." }, error },
    },
    space: {
      description: "How many more bytes the store can take (null when unknown or unlimited), and whether its data is kept under storage pressure.",
      payload: { reply: { ...reply, required: true } },
      replies: { available: { type: "number | null", description: "Bytes it can still take, or null." }, persisted: { type: "boolean", description: "Kept under storage pressure." }, error },
    },
    persist: {
      description: "Ask that the store's data is kept under storage pressure (navigator.storage.persist in browsers). The browser may say no, or ask the user first, so the answer may take long or never come.",
      payload: { reply },
      replies: { persisted: { type: "boolean", description: "Whether the data is now kept." }, error },
    },
  },
};
