// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/**
 * Prints with the browser's print dialog (Delphi's TPrinter and TPrintDialog; the person picks the printer
 * or "Save as PDF" there). print prints the page; printHtml and printText print a document of their own
 * through a hidden frame.
 *
 * @platform browser
 * @tags system, dialogs, browser
 */
export class Print extends Component {
  /** The page; null means globalThis.document. */
  document: Document | null = null;

  /** Print the whole page. */
  print(): void {
    this.#doc().defaultView?.print?.();
  }

  /**
   * Print an HTML document (BeginDoc … EndDoc).
   * @replies ok: boolean - The print dialog was opened.
   */
  printHtml({ html, title = "", reply }: { html: string; title?: string; reply?: Reply }): void {
    const doc = this.#doc();
    const frame = doc.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;left:-10px;top:-10px";
    frame.srcdoc = /<html[\s>]/i.test(html) ? html : `<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)}</title></head><body>${html}</body></html>`;
    frame.addEventListener("load", () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print?.();
        this.reply(reply, { ok: true });
      } catch (error) {
        this.reply(reply, { error: String(error) });
      }
      setTimeout(() => frame.remove(), 1000);
    });
    doc.body.append(frame);
  }

  /** Print plain text, keeping its lines. */
  printText({ text, title = "", reply }: { text: string; title?: string; reply?: Reply }): void {
    this.printHtml({ html: `<pre style="white-space:pre-wrap;font:12pt/1.4 ui-monospace,monospace">${escape(text)}</pre>`, title, ...(reply ? { reply } : {}) });
  }

  #doc(): Document {
    return this.document ?? globalThis.document;
  }
}

export default Print;
