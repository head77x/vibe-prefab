// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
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
  type BrowserStorageManager,
  browserPersist,
  browserSpace,
  browserStorage,
  utf8Encoder,
} from "../../interfaces/storage.js";

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

/** An entry holding bytes: its size and how many chunks (Blobs) hold them, in the chunk store under [key, 0…]. */
type BytesMeta = { size: number; chunks: number };
/** A stored value: text (written with write), or the metadata of a bytes entry. */
type Stored = string | BytesMeta;

const isMeta = (value: unknown): value is BytesMeta => typeof value === "object" && value !== null && typeof (value as BytesMeta).size === "number";
/** Delete the pieces of the bytes entry that `old` describes (nothing for text or a missing entry). */
const dropChunks = (chunks: IDBObjectStore, key: string, old: unknown) => {
  if (isMeta(old)) for (let i = 0; i < old.chunks; i++) chunks.delete([key, i]);
};
const blobOf = (bytes: Uint8Array) => new Blob([bytes.slice() as Uint8Array<ArrayBuffer>]);

/**
 * Storage backed by IndexedDB. Works in browsers, including pages opened from file://. Text entries are
 * stored as strings; bytes entries as a chain of Blobs (one per write), so appending a piece of a large file
 * never rewrites what is already stored, and blob answers a Blob made of the stored pieces. Implements storage.
 *
 * @implements storage
 * @platform browser
 * @tags storage, browser
 */
export class StorageIndexedDb extends Component {
  /** IndexedDB database name. */
  databaseName = "prefab";
  /** Object store name inside the database; bytes go to "<storeName>-chunks" beside it. */
  storeName = "entries";
  /** IndexedDB factory to use; null means globalThis.indexedDB. Tests pass a fake. */
  indexedDB: IDBFactory | null = null;
  /** The browser's storage manager for space and persist; null means navigator.storage. Tests pass a fake. */
  storageManager: BrowserStorageManager | null = null;

  #db: Promise<IDBDatabase> | undefined;

  destroy(): void {
    this.#db?.then((db) => db.close()).catch(() => undefined);
  }

  list({ prefix = "", reply }: StorageListRequest): void {
    this.#run(reply, async () => {
      const [store] = await this.#stores("readonly");
      const keys = (await request(store.getAllKeys())).filter((k): k is string => typeof k === "string" && k.startsWith(prefix)).sort();
      return { keys };
    });
  }

  read({ keys, reply }: StorageReadRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const [store, chunks] = await this.#stores("readonly");
      const found = await Promise.all(keys.map((key) => this.#entry(store, chunks, key)));
      const entries = [];
      for (const [i, value] of found.entries()) {
        if (value === undefined) continue;
        entries.push({ key: keys[i] as string, text: typeof value === "string" ? value : await value.text() });
      }
      return { entries };
    });
  }

  write({ key, text, reply }: StorageWriteRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const [store, chunks] = await this.#stores("readwrite");
      dropChunks(chunks, key, await request(store.get(key)));
      store.put(text, key);
      await finished(store.transaction);
      return { key };
    });
  }

  remove({ key, reply }: StorageRemoveRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const [store, chunks] = await this.#stores("readwrite");
      const old = await request(store.get(key));
      dropChunks(chunks, key, old);
      store.delete(key);
      await finished(store.transaction);
      return { removed: old !== undefined };
    });
  }

  /**
   * Write bytes: replace the entry, or with append add them to its end as one more stored piece.
   * @replies key: string - The written key.
   * @replies size: number - The entry's size in bytes after the write.
   */
  writeBytes({ key, bytes, append = false, reply }: StorageWriteBytesRequest): void {
    const error = storageBytesError(key, bytes);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const [store, chunks] = await this.#stores("readwrite");
      const old = (await request(store.get(key))) as Stored | undefined;
      let meta: BytesMeta;
      if (append && isMeta(old)) meta = old;
      else {
        dropChunks(chunks, key, old);
        meta = { size: 0, chunks: 0 };
        if (append && typeof old === "string" && old) {
          // A text entry becomes the first piece of a bytes entry.
          const encoded = utf8Encoder.encode(old);
          chunks.put(blobOf(encoded), [key, 0]);
          meta = { size: encoded.length, chunks: 1 };
        }
      }
      chunks.put(blobOf(bytes), [key, meta.chunks]);
      const next = { size: meta.size + bytes.length, chunks: meta.chunks + 1 };
      store.put(next, key);
      await finished(store.transaction);
      return { key, size: next.size };
    });
  }

  /**
   * Read a range of an entry's bytes.
   * @replies bytes: Uint8Array - The bytes read.
   * @replies size: number - The whole entry's size in bytes.
   */
  readBytes({ key, offset = 0, length, reply }: StorageReadBytesRequest): void {
    const error = storageKeyError(key) ?? storageRangeError(offset, length);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const [store, chunks] = await this.#stores("readonly");
      const value = await this.#entry(store, chunks, key);
      if (value === undefined) return { error: storageMissing(key) };
      const blob = typeof value === "string" ? new Blob([value]) : value;
      const [start, end] = storageRange(blob.size, offset, length);
      return { bytes: new Uint8Array(await blob.slice(start, end).arrayBuffer()), size: blob.size };
    });
  }

  /**
   * The size in bytes of several entries; missing keys are left out.
   * @replies entries: StorageStat[] - Found { key, size } entries, in the requested order.
   */
  stat({ keys, reply }: StorageStatRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const [store] = await this.#stores("readonly");
      const values = await Promise.all(keys.map((key) => request(store.get(key) as IDBRequest<unknown>)));
      return {
        entries: keys.flatMap((key, i) => {
          const value = values[i];
          return typeof value === "string" ? [{ key, size: utf8Encoder.encode(value).length }] : isMeta(value) ? [{ key, size: value.size }] : [];
        }),
      };
    });
  }

  /**
   * The whole entry as a Blob made of its stored pieces.
   * @replies blob: Blob - The entry's bytes.
   */
  blob({ key, type = "", reply }: StorageBlobRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const [store, chunks] = await this.#stores("readonly");
      const value = await this.#entry(store, chunks, key);
      if (value === undefined) return { error: storageMissing(key) };
      return { blob: new Blob([value], { type }) };
    });
  }

  /**
   * The site's remaining quota, and whether the browser keeps its data under storage pressure.
   * @replies available: number | null - Bytes the site can still store, or null when the browser does not say.
   * @replies persisted: boolean - Kept under storage pressure.
   */
  space({ reply }: StorageSpaceRequest): void {
    this.#run(reply, () => browserSpace(browserStorage(this.storageManager)));
  }

  /**
   * Ask the browser to keep the site's data under storage pressure (navigator.storage.persist).
   * @replies persisted: boolean - Whether the data is now kept.
   */
  persist({ reply }: StorageSpaceRequest): void {
    this.#run(reply, () => browserPersist(browserStorage(this.storageManager)));
  }

  /** An entry as text, or as a Blob of its pieces; undefined when missing. */
  async #entry(store: IDBObjectStore, chunks: IDBObjectStore, key: string): Promise<string | Blob | undefined> {
    const value = (await request(store.get(key))) as Stored | undefined;
    if (typeof value === "string") return value;
    if (!isMeta(value)) return undefined;
    const pieces = await Promise.all(Array.from({ length: value.chunks }, (_, i) => request(chunks.get([key, i]) as IDBRequest<Blob>)));
    return new Blob(pieces);
  }

  async #stores(mode: IDBTransactionMode): Promise<[IDBObjectStore, IDBObjectStore]> {
    this.#db ??= new Promise((resolve, reject) => {
      const factory = this.indexedDB ?? globalThis.indexedDB;
      if (!factory) throw new Error("IndexedDB is not available in this environment.");
      const req = factory.open(this.databaseName, 2);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(this.storeName)) req.result.createObjectStore(this.storeName);
        if (!req.result.objectStoreNames.contains(this.#chunkStore)) req.result.createObjectStore(this.#chunkStore);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = await this.#db;
    const tx = db.transaction([this.storeName, this.#chunkStore], mode);
    return [tx.objectStore(this.storeName), tx.objectStore(this.#chunkStore)];
  }

  get #chunkStore(): string {
    return `${this.storeName}-chunks`;
  }

  #run(reply: Reply | undefined, work: () => Promise<Record<string, unknown>>): void {
    this.defer(
      work().then(
        (result) => this.reply(reply, result),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }
}

export default StorageIndexedDb;
