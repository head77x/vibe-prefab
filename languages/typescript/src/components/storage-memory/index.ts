// SPDX-License-Identifier: Apache-2.0
import { Component } from "../../framework/component.js";
import {
  storageBytesError,
  storageKeyError,
  storageMissing,
  storageRange,
  storageRangeError,
  type StorageBlobRequest,
  type StorageListRequest,
  type StorageReadBytesRequest,
  type StorageReadRequest,
  type StorageRemoveRequest,
  type StorageStatRequest,
  type StorageWriteBytesRequest,
  type StorageWriteRequest,
  type StorageSpaceRequest,
  utf8Decoder,
  utf8Encoder,
} from "../../interfaces/storage.js";

/**
 * Storage that keeps entries in memory. Implements storage; for tests and previews.
 *
 * @implements storage
 * @tags storage, test
 */
export class StorageMemory extends Component {
  /** Entries to start with, as key -> text. */
  initial: Record<string, string> = {};

  readonly #entries = new Map<string, Uint8Array>();

  start(): void {
    for (const [key, text] of Object.entries(this.initial)) if (!storageKeyError(key)) this.#entries.set(key, utf8Encoder.encode(text));
  }

  list({ prefix = "", reply }: StorageListRequest): void {
    this.reply(reply, { keys: [...this.#entries.keys()].filter((key) => key.startsWith(prefix)).sort() });
  }

  read({ keys, reply }: StorageReadRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.reply(reply, { entries: keys.flatMap((key) => (this.#entries.has(key) ? [{ key, text: utf8Decoder.decode(this.#entries.get(key)) }] : [])) });
  }

  write({ key, text, reply }: StorageWriteRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#entries.set(key, utf8Encoder.encode(text));
    this.reply(reply, { key });
  }

  remove({ key, reply }: StorageRemoveRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.reply(reply, { removed: this.#entries.delete(key) });
  }

  /**
   * Write bytes: replace the entry, or with append add them to its end.
   * @replies key: string - The written key.
   * @replies size: number - The entry's size in bytes after the write.
   */
  writeBytes({ key, bytes, append = false, reply }: StorageWriteBytesRequest): void {
    const error = storageBytesError(key, bytes);
    if (error) return this.reply(reply, { error });
    const old = append ? this.#entries.get(key) : undefined;
    const next = new Uint8Array((old?.length ?? 0) + bytes.length);
    if (old) next.set(old);
    next.set(bytes, old?.length ?? 0);
    this.#entries.set(key, next);
    this.reply(reply, { key, size: next.length });
  }

  /**
   * Read a range of an entry's bytes.
   * @replies bytes: Uint8Array - The bytes read.
   * @replies size: number - The whole entry's size in bytes.
   */
  readBytes({ key, offset = 0, length, reply }: StorageReadBytesRequest): void {
    const error = storageKeyError(key) ?? storageRangeError(offset, length);
    if (error) return this.reply(reply, { error });
    const entry = this.#entries.get(key);
    if (!entry) return this.reply(reply, { error: storageMissing(key) });
    const [start, end] = storageRange(entry.length, offset, length);
    this.reply(reply, { bytes: entry.slice(start, end), size: entry.length });
  }

  /**
   * The size in bytes of several entries; missing keys are left out.
   * @replies entries: StorageStat[] - Found { key, size } entries, in the requested order.
   */
  stat({ keys, reply }: StorageStatRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.reply(reply, { entries: keys.flatMap((key) => (this.#entries.has(key) ? [{ key, size: (this.#entries.get(key) as Uint8Array).length }] : [])) });
  }

  /**
   * The whole entry as a Blob.
   * @replies blob: Blob - The entry's bytes.
   */
  blob({ key, type = "", reply }: StorageBlobRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    const entry = this.#entries.get(key);
    if (!entry) return this.reply(reply, { error: storageMissing(key) });
    this.reply(reply, { blob: new Blob([entry.slice() as Uint8Array<ArrayBuffer>], { type }) });
  }

  /**
   * Memory has no fixed limit and is never kept.
   * @replies available: number | null - Always null (no fixed limit).
   * @replies persisted: boolean - Always false.
   */
  space({ reply }: StorageSpaceRequest): void {
    this.reply(reply, { available: null, persisted: false });
  }

  /**
   * Memory cannot be kept.
   * @replies persisted: boolean - Always false.
   */
  persist({ reply }: StorageSpaceRequest): void {
    this.reply(reply, { persisted: false });
  }
}

export default StorageMemory;
