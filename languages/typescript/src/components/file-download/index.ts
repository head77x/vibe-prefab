// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

/**
 * Hands text to the browser as a file (a Blob URL): save downloads it (a link with the download attribute), open
 * shows it in a new tab (an editor's Launch, Unity's Application.OpenURL for a page it made). Works from file:// pages.
 * @tags file, browser
 */
export class FileDownload extends Component {
  /** The page; null means globalThis.document. */
  document: Document | null = null;

  save({ name, text, type = "text/html", reply }: { name: string; text: string; type?: string; reply?: Reply }): void {
    const doc = this.document ?? globalThis.document;
    if (typeof name !== "string" || name.trim() === "") return this.reply(reply, { error: "The file needs a name." });
    const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    const link = doc.createElement("a");
    link.href = url;
    link.download = name.replace(/[\\/:*?"<>|]+/g, "-");
    link.style.display = "none";
    doc.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.reply(reply, { saved: link.download, bytes: new Blob([text]).size });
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
}

export default FileDownload;
