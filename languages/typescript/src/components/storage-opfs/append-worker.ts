// SPDX-License-Identifier: Apache-2.0
/**
 * The Worker storage-opfs appends through. Only a Worker may open a file with createSyncAccessHandle, which
 * writes into the file itself. The other way in, createWritable({ keepExistingData: true }), first copies the
 * whole file, so a file of hundreds of megabytes written in pieces would be copied over and over.
 *
 * The code is a string because the Worker starts from a blob: URL: a single-HTML app has no second file.
 */

export type AppendRequest = { id: number; directory: string; key: string; bytes: Uint8Array; append: boolean };
/** size after the write, or what went wrong (unsupported: this browser's Workers have no sync access handles). */
export type AppendAnswer = { id: number; size?: number; error?: { name: string; message: string }; unsupported?: boolean };
/** The parts of a Worker storage-opfs uses, so tests can pass a stand-in. */
export type AppendWorker = {
  postMessage(message: AppendRequest): void;
  terminate(): void;
  onmessage: ((event: { data: AppendAnswer }) => void) | null;
  onerror: ((event: { preventDefault?(): void }) => void) | null;
};

export const APPEND_WORKER_SOURCE = `"use strict";
let last = Promise.resolve();
const one = async ({ id, directory, key, bytes, append }) => {
  let handle;
  try {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle(directory, { create: true });
    const file = await folder.getFileHandle(key, { create: true });
    if (!file.createSyncAccessHandle) return postMessage({ id, unsupported: true });
    handle = await file.createSyncAccessHandle();
    const start = append ? handle.getSize() : 0;
    try {
      if (!append) handle.truncate(0);
      let done = 0;
      while (done < bytes.length) {
        const wrote = handle.write(done ? bytes.subarray(done) : bytes, { at: start + done });
        if (!(wrote > 0)) throw new DOMException("The storage took no more bytes.", "QuotaExceededError");
        done += wrote;
      }
      handle.flush();
    } catch (failure) {
      try { handle.truncate(start); handle.flush(); } catch {}
      throw failure;
    }
    postMessage({ id, size: start + bytes.length });
  } catch (failure) {
    postMessage({ id, error: { name: String(failure && failure.name || "Error"), message: String(failure && failure.message || failure) } });
  } finally {
    if (handle) handle.close();
  }
};
onmessage = ({ data }) => { last = last.then(() => one(data)); };
`;

/** Start the Worker, or null where there are no Workers or blob: URLs (Node, or a page whose policy forbids them). */
export function startAppendWorker(): AppendWorker | null {
  const g = globalThis as unknown as { Worker?: new (url: string) => AppendWorker };
  if (!g.Worker || typeof URL.createObjectURL !== "function") return null;
  try {
    // The URL is not revoked: some browsers read it only after the constructor has returned.
    return new g.Worker(URL.createObjectURL(new Blob([APPEND_WORKER_SOURCE], { type: "text/javascript" })));
  } catch {
    return null;
  }
}
