// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import {
  STORAGE_KEY_PATTERN,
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
  storageFailure,
  utf8Encoder,
} from "../../interfaces/storage.js";
import { type AppendAnswer, type AppendWorker, startAppendWorker } from "./append-worker.js";

/** The parts of the File System API this component uses (OPFS handles, and fakes in tests). */
export type OpfsWritable = { seek(position: number): Promise<void>; write(data: Uint8Array<ArrayBuffer> | string): Promise<void>; close(): Promise<void> };
export type OpfsFileHandle = { getFile(): Promise<File | Blob>; createWritable(options?: { keepExistingData?: boolean }): Promise<OpfsWritable> };
export type OpfsDirectoryHandle = {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<OpfsDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<OpfsFileHandle>;
  removeEntry(name: string): Promise<void>;
  keys(): AsyncIterable<string>;
};
/** Where the root directory, space, and persistence come from: navigator.storage, or a fake in tests. */
export type OpfsStorageManager = BrowserStorageManager & { getDirectory(): Promise<OpfsDirectoryHandle> };

const isMissing = (error: unknown) => (error as { name?: unknown } | null)?.name === "NotFoundError";

/**
 * Storage in the Origin Private File System (OPFS): one file per key in a folder of the site's private,
 * disk-backed file system. It suits large files: bytes are appended in place, ranges are read straight from
 * the file, and blob answers the File itself, which reads from disk. Bytes are written through a small Worker,
 * the only place browsers let a page write into a file without copying it first; where that is not available,
 * they are written from the page, which copies the file for every appended piece. Needs a page served over http(s) (OPFS
 * does not work from file://; use storage-indexeddb there). Implements storage.
 *
 * @implements storage
 * @platform browser
 * @tags storage, browser
 */
export class StorageOpfs extends Component {
  /** Folder inside the site's OPFS root that holds one file per entry. Created on first use. */
  directory = "prefab";
  /** Where the OPFS root comes from; null means navigator.storage. Tests pass a fake. */
  storageManager: OpfsStorageManager | null = null;
  /** Starts the Worker that writes bytes in place; null means the built-in one (and none when storageManager is given). Tests pass a fake. */
  startWorker: (() => AppendWorker | null) | null = null;

  /** The Worker, once asked for; null when there is none or it cannot write in place. */
  #worker: AppendWorker | null | undefined;
  #writes = new Map<number, (answer: AppendAnswer) => void>();
  #nextWrite = 1;
  #dir: Promise<OpfsDirectoryHandle> | undefined;

  destroy(): void {
    this.#stopWorker("the storage component was destroyed");
  }

  list({ prefix = "", reply }: StorageListRequest): void {
    this.#run(reply, async () => {
      const keys: string[] = [];
      for await (const name of (await this.#folder()).keys()) if (STORAGE_KEY_PATTERN.test(name) && name.startsWith(prefix)) keys.push(name);
      return { keys: keys.sort() };
    });
  }

  read({ keys, reply }: StorageReadRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const entries = [];
      for (const key of keys) {
        const file = await this.#file(key);
        if (file) entries.push({ key, text: await file.text() });
      }
      return { entries };
    });
  }

  write({ key, text, reply }: StorageWriteRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const handle = await (await this.#folder()).getFileHandle(key, { create: true });
      // createWritable replaces the file at once when it closes; Safari before 26 only has the Worker's way.
      if (typeof handle.createWritable !== "function" && (await this.#writeInPlace(key, utf8Encoder.encode(text), false)) !== undefined) return { key };
      const out = await handle.createWritable();
      await out.write(text);
      await out.close();
      return { key };
    });
  }

  remove({ key, reply }: StorageRemoveRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      try {
        await (await this.#folder()).removeEntry(key);
        return { removed: true };
      } catch (failure) {
        if (isMissing(failure)) return { removed: false };
        throw failure;
      }
    });
  }

  /**
   * Write bytes: replace the file, or with append add them to its end in place.
   * @replies key: string - The written key.
   * @replies size: number - The entry's size in bytes after the write.
   */
  writeBytes({ key, bytes, append = false, reply }: StorageWriteBytesRequest): void {
    const error = storageBytesError(key, bytes);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const folder = await this.#folder();
      const inPlace = await this.#writeInPlace(key, bytes, append);
      if (inPlace !== undefined) return { key, size: inPlace };
      const handle = await folder.getFileHandle(key, { create: true });
      const start = append ? (await handle.getFile()).size : 0;
      const out = await handle.createWritable({ keepExistingData: append });
      await out.seek(start);
      await out.write(bytes as Uint8Array<ArrayBuffer>);
      await out.close();
      return { key, size: start + bytes.length };
    });
  }

  /**
   * Read a range of a file's bytes.
   * @replies bytes: Uint8Array - The bytes read.
   * @replies size: number - The whole entry's size in bytes.
   */
  readBytes({ key, offset = 0, length, reply }: StorageReadBytesRequest): void {
    const error = storageKeyError(key) ?? storageRangeError(offset, length);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const file = await this.#file(key);
      if (!file) return { error: storageMissing(key) };
      const [start, end] = storageRange(file.size, offset, length);
      return { bytes: new Uint8Array(await file.slice(start, end).arrayBuffer()), size: file.size };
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
      const entries = [];
      for (const key of keys) {
        const file = await this.#file(key);
        if (file) entries.push({ key, size: file.size });
      }
      return { entries };
    });
  }

  /**
   * The file itself as a Blob, which reads from disk.
   * @replies blob: Blob - The entry's bytes.
   */
  blob({ key, type = "", reply }: StorageBlobRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const file = await this.#file(key);
      if (!file) return { error: storageMissing(key) };
      return { blob: type && file.type !== type ? file.slice(0, file.size, type) : file };
    });
  }

  /**
   * The site's remaining quota, and whether the browser keeps its data under storage pressure.
   * @replies available: number | null - Bytes the site can still store, or null when the browser does not say.
   * @replies persisted: boolean - Kept under storage pressure.
   */
  space({ reply }: StorageSpaceRequest): void {
    this.#run(reply, () => browserSpace(this.#manager()));
  }

  /**
   * Ask the browser to keep the site's data under storage pressure (navigator.storage.persist).
   * @replies persisted: boolean - Whether the data is now kept.
   */
  persist({ reply }: StorageSpaceRequest): void {
    this.#run(reply, () => browserPersist(this.#manager()));
  }

  /** Write through the Worker; answers the entry's size after it, or undefined when this browser cannot. */
  async #writeInPlace(key: string, bytes: Uint8Array, append: boolean): Promise<number | undefined> {
    if (this.#worker === undefined) {
      const worker = this.startWorker ? this.startWorker() : this.storageManager ? null : startAppendWorker();
      this.#worker = worker;
      if (worker) {
        worker.onmessage = ({ data }) => {
          const done = this.#writes.get(data.id);
          this.#writes.delete(data.id);
          done?.(data);
        };
        worker.onerror = (event) => {
          event.preventDefault?.();
          this.#stopWorker();
        };
      }
    }
    const worker = this.#worker;
    if (!worker) return undefined;
    const id = this.#nextWrite++;
    const answer = await new Promise<AppendAnswer>((resolve) => {
      this.#writes.set(id, resolve);
      worker.postMessage({ id, directory: this.directory, key, bytes, append });
    });
    if (answer.unsupported) {
      this.#stopWorker();
      return undefined;
    }
    if (answer.error) throw Object.assign(new Error(answer.error.message), { name: answer.error.name });
    return answer.size;
  }

  /** Stop the Worker. Writes it still had go on without it, or fail with `error`. */
  #stopWorker(error?: string): void {
    this.#worker?.terminate();
    this.#worker = null;
    const waiting = [...this.#writes.entries()];
    this.#writes.clear();
    for (const [id, done] of waiting) done(error ? { id, error: { name: "AbortError", message: error } } : { id, unsupported: true });
  }

  #manager(): OpfsStorageManager | null {
    return this.storageManager ?? (globalThis as unknown as { navigator?: { storage?: OpfsStorageManager } }).navigator?.storage ?? null;
  }

  /** The entry's file, or undefined when it does not exist. */
  async #file(key: string): Promise<File | Blob | undefined> {
    try {
      return await (await (await this.#folder()).getFileHandle(key)).getFile();
    } catch (failure) {
      if (isMissing(failure)) return undefined;
      throw failure;
    }
  }

  #folder(): Promise<OpfsDirectoryHandle> {
    this.#dir ??= (async () => {
      const manager = this.#manager();
      if (!manager?.getDirectory) throw new Error("OPFS is not available here (it needs a page served over http or https).");
      return (await manager.getDirectory()).getDirectoryHandle(this.directory, { create: true });
    })();
    this.#dir.catch(() => (this.#dir = undefined));
    return this.#dir;
  }

  #run(reply: Reply | undefined, work: () => Promise<Record<string, unknown>>): void {
    this.defer(
      work().then(
        (result) => this.reply(reply, result),
        (failure: unknown) => this.reply(reply, storageFailure(failure)),
      ),
    );
  }
}

export default StorageOpfs;
