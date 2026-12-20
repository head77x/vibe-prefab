// SPDX-License-Identifier: Apache-2.0
import { openAsBlob } from "node:fs";
import { appendFile, mkdir, open, readFile, readdir, rm, stat, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";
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
} from "../../interfaces/storage.js";

const isMissing = (error: unknown) => (error as { code?: unknown } | null)?.code === "ENOENT";

/**
 * Storage that keeps each entry as a file named <key><extension> in one folder (text as UTF-8). Implements storage.
 *
 * @implements storage
 * @platform node
 * @tags storage, file, node
 */
export class StorageFs extends Component {
  /** Folder that holds one file per entry. Created on the first write. */
  root = "storage";
  /** File name extension added to every key, such as ".md". */
  extension = "";

  list({ prefix = "", reply }: StorageListRequest): void {
    this.#run(reply, async () => {
      let names: string[];
      try {
        names = await readdir(this.root);
      } catch (error) {
        if (isMissing(error)) return { keys: [] };
        throw error;
      }
      const keys = names
        .filter((name) => name.endsWith(this.extension))
        .map((name) => name.slice(0, name.length - this.extension.length))
        .filter((key) => STORAGE_KEY_PATTERN.test(key) && key.startsWith(prefix))
        .sort();
      return { keys };
    });
  }

  read({ keys, reply }: StorageReadRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const entries = [];
      for (const key of keys) {
        try {
          entries.push({ key, text: await readFile(this.#path(key), "utf8") });
        } catch (failure) {
          if (!isMissing(failure)) throw failure;
        }
      }
      return { entries };
    });
  }

  write({ key, text, reply }: StorageWriteRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      await mkdir(this.root, { recursive: true });
      await writeFile(this.#path(key), text, "utf8");
      return { key };
    });
  }

  remove({ key, reply }: StorageRemoveRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      try {
        await rm(this.#path(key));
        return { removed: true };
      } catch (failure) {
        if (isMissing(failure)) return { removed: false };
        throw failure;
      }
    });
  }

  /**
   * Write bytes: replace the file, or with append add them to its end.
   * @replies key: string - The written key.
   * @replies size: number - The entry's size in bytes after the write.
   */
  writeBytes({ key, bytes, append = false, reply }: StorageWriteBytesRequest): void {
    const error = storageBytesError(key, bytes);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      await mkdir(this.root, { recursive: true });
      await (append ? appendFile : writeFile)(this.#path(key), bytes);
      return { key, size: (await stat(this.#path(key))).size };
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
      let file;
      try {
        file = await open(this.#path(key), "r");
      } catch (failure) {
        if (isMissing(failure)) return { error: storageMissing(key) };
        throw failure;
      }
      try {
        const { size } = await file.stat();
        const [start, end] = storageRange(size, offset, length);
        const bytes = new Uint8Array(end - start);
        let done = 0;
        while (done < bytes.length) {
          const { bytesRead } = await file.read(bytes, done, bytes.length - done, start + done);
          if (bytesRead === 0) break;
          done += bytesRead;
        }
        return { bytes: done === bytes.length ? bytes : bytes.slice(0, done), size };
      } finally {
        await file.close();
      }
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
        try {
          entries.push({ key, size: (await stat(this.#path(key))).size });
        } catch (failure) {
          if (!isMissing(failure)) throw failure;
        }
      }
      return { entries };
    });
  }

  /**
   * The whole file as a Blob that reads from disk (valid until the entry changes).
   * @replies blob: Blob - The entry's bytes.
   */
  blob({ key, type = "", reply }: StorageBlobRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      try {
        await stat(this.#path(key));
      } catch (failure) {
        if (isMissing(failure)) return { error: storageMissing(key) };
        throw failure;
      }
      return { blob: await openAsBlob(this.#path(key), { type }) };
    });
  }

  /**
   * The free space on the disk that holds the folder; files stay until removed.
   * @replies available: number | null - Free bytes for this process on that disk.
   * @replies persisted: boolean - Always true.
   */
  space({ reply }: StorageSpaceRequest): void {
    this.#run(reply, async () => {
      await mkdir(this.root, { recursive: true });
      const fs = await statfs(this.root);
      return { available: Number(fs.bavail) * Number(fs.bsize), persisted: true };
    });
  }

  /**
   * Files are already kept.
   * @replies persisted: boolean - Always true.
   */
  persist({ reply }: StorageSpaceRequest): void {
    this.reply(reply, { persisted: true });
  }

  #path(key: string): string {
    return join(this.root, key + this.extension);
  }

  /** Run file work in the background and answer with its result, or with { error }. */
  #run(reply: Reply | undefined, work: () => Promise<Record<string, unknown>>): void {
    this.defer(
      work().then(
        (result) => this.reply(reply, result),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }
}

export default StorageFs;
