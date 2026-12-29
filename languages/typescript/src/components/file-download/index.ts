// SPDX-License-Identifier: Apache-2.0
import { decodeBytes, type ByteSource } from "../../framework/bytes.js";
import { Component, type Reply } from "../../framework/component.js";

/**
 * Hands a file to the browser as a Blob URL: save and downloadBytes download it (a link with the download
 * attribute), open shows text in a new tab (an editor's Launch, Unity's Application.OpenURL for a page it made).
 * downloadBytes keeps the bytes binary, so a .docx is not corrupted by a text charset. Works from file:// pages.
 * A page inside another one is often not allowed to start downloads; deliver then hands the file to its host.
 * @tags file, browser
 */
export class FileDownload extends Component {
  /** The page; null means globalThis.document. */
  document: Document | null = null;
  /** Hands a finished file to the user in the host's own way; it rejects when the file was not taken. null uses a link with the download attribute. */
  deliver: ((name: string, file: Blob) => Promise<unknown>) | null = null;

  /**
   * Download text as a file. The text is UTF-8.
   * @replies saved: string - The file name used.
   * @replies bytes: number - How many bytes were saved.
   * @replies error: string - Why it failed.
   */
  save({ name, text, type = "text/html", reply }: { name: string; text: string; type?: string; reply?: Reply }): void {
    if (!this.#named(name, reply)) return;
    this.#download(name, new Blob([text], { type: `${type};charset=utf-8` }), reply);
  }

  /**
   * Download bytes as a file (a .docx, an image). The bytes are not encoded as text.
   * bytes is a Uint8Array, an ArrayBuffer, a list of byte values, or base64.
   * @replies saved: string - The file name used.
   * @replies bytes: number - How many bytes were saved.
   * @replies error: string - Why it failed.
   */
  downloadBytes({ name, bytes, type = "application/octet-stream", reply }: { name: string; bytes: ByteSource; type?: string; reply?: Reply }): void {
    if (!this.#named(name, reply)) return;
    const data = decodeBytes(bytes);
    if (!data) return this.reply(reply, { error: "The file needs bytes." });
    const mime = typeof type === "string" && type.trim() !== "" ? type.trim() : "application/octet-stream";
    const buffer = new ArrayBuffer(data.byteLength);
    new Uint8Array(buffer).set(data);
    this.#download(name, new Blob([buffer], { type: mime }), reply);
  }

  /**
   * Open text (a page, by default) in a new tab. Call it from a click: browsers block tabs opened otherwise.
   * @replies opened: boolean - Whether the tab opened.
   * @replies error: string - Why it did not (a blocked popup).
   */
  open({ text, type = "text/html", reply }: { text: string; type?: string; reply?: Reply }): void {
    const doc = this.document ?? globalThis.document;
    const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    const tab = doc.defaultView?.open(url, "_blank");
    // The tab reads the Blob while it loads; keep the URL for a while.
    const timer = setTimeout(() => URL.revokeObjectURL(url), 60000) as unknown as { unref?: () => void };
    timer.unref?.();
    this.reply(reply, tab ? { opened: true } : { opened: false, error: "The browser blocked the new tab." });
  }

  #named(name: string, reply: Reply | undefined): boolean {
    if (typeof name === "string" && name.trim() !== "") return true;
    this.reply(reply, { error: "The file needs a name." });
    return false;
  }

  #download(name: string, blob: Blob, reply: Reply | undefined): void {
    const saved = name.replace(/[\\/:*?"<>|]+/g, "-");
    if (this.deliver) {
      return this.defer(
        this.deliver(saved, blob).then(
          () => this.reply(reply, { saved, bytes: blob.size }),
          (failure: unknown) => this.reply(reply, { error: (failure as { message?: string } | null)?.message ?? String(failure) }),
        ),
      );
    }
    const doc = this.document ?? globalThis.document;
    const url = URL.createObjectURL(blob);
    const link = doc.createElement("a");
    link.href = url;
    link.download = saved;
    link.style.display = "none";
    doc.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.reply(reply, { saved, bytes: blob.size });
  }
}

export default FileDownload;
