// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

type RichClip = { html: string; text: string };

type ClipItem = { types: string[]; getType(type: string): Promise<Blob> };

type SystemClipboard = {
  writeText(text: string): Promise<void>;
  readText(): Promise<string>;
  write?(items: unknown[]): Promise<void>;
  read?(): Promise<ClipItem[]>;
};

/**
 * Copies and pastes text (Delphi's Clipboard: AsText) and rich content (HTML together with plain text).
 * It uses the system clipboard where the platform has one and allows it — write and read of text/html plus
 * text/plain, falling back to plain text when the platform refuses rich content — and otherwise keeps the
 * content itself, so copy and paste still work inside the Program and in headless tests.
 *
 * @tags system, vcl
 */
export class Clipboard extends Component {
  /** Use the system clipboard when there is one; off keeps text inside the Program only. */
  system = true;

  #text = "";
  #html = "";

  /**
   * Copy text. Rich HTML kept beside it is cleared.
   * @replies ok: boolean - Copied (also when only kept inside the Program).
   */
  setText({ text, reply }: { text: string; reply?: Reply }): void {
    this.#text = text;
    this.#html = "";
    const clip = this.#clip();
    if (!clip) return this.reply(reply, { ok: true });
    this.defer(
      clip.writeText(text).then(
        () => this.reply(reply, { ok: true }),
        () => this.reply(reply, { ok: true }),
      ),
    );
  }

  /**
   * Paste text.
   * @replies text: string - The clipboard's text.
   */
  getText({ reply }: { reply?: Reply }): void {
    const clip = this.#clip();
    if (!clip) return this.reply(reply, { text: this.#text });
    this.defer(
      clip.readText().then(
        (text) => this.reply(reply, { text }),
        () => this.reply(reply, { text: this.#text }),
      ),
    );
  }

  /**
   * Copy HTML and the plain text that goes with it.
   * @replies ok: boolean - Copied (also when only kept inside the Program, or when rich write falls back to plain text).
   */
  setRichContent({ html, text, reply }: { html: string; text: string; reply?: Reply }): void {
    this.#html = html;
    this.#text = text;
    const clip = this.#clip();
    if (!clip) return this.reply(reply, { ok: true });
    this.defer(
      this.#writeRich(clip, { html, text }).then(
        () => this.reply(reply, { ok: true }),
        () => this.reply(reply, { ok: true }),
      ),
    );
  }

  /**
   * Paste HTML and plain text together.
   * @replies html: string - The clipboard's HTML (empty when only plain text is there).
   * @replies text: string - The clipboard's plain text.
   */
  getRichContent({ reply }: { reply?: Reply }): void {
    const clip = this.#clip();
    if (!clip) return this.reply(reply, { html: this.#html, text: this.#text });
    this.defer(
      this.#readRich(clip).then(
        (content) => this.reply(reply, content),
        () => this.reply(reply, { html: this.#html, text: this.#text }),
      ),
    );
  }

  clear(): void {
    this.setText({ text: "" });
  }

  #clip(): SystemClipboard | undefined {
    return this.system ? (globalThis as unknown as { navigator?: { clipboard?: SystemClipboard } }).navigator?.clipboard : undefined;
  }

  async #writeRich(clip: SystemClipboard, content: RichClip): Promise<void> {
    const Item = (globalThis as { ClipboardItem?: new (items: Record<string, Blob>) => unknown }).ClipboardItem;
    if (clip.write && Item) {
      try {
        const item = new Item({
          "text/html": new Blob([content.html], { type: "text/html" }),
          "text/plain": new Blob([content.text], { type: "text/plain" }),
        });
        await clip.write([item]);
        return;
      } catch {
        // The platform refused rich content; plain text still lands.
      }
    }
    await clip.writeText(content.text);
  }

  async #readRich(clip: SystemClipboard): Promise<RichClip> {
    if (clip.read) {
      try {
        const items = await clip.read();
        let html = "";
        let text = "";
        let sawHtml = false;
        let sawText = false;
        for (const item of items) {
          if (item.types.includes("text/html")) {
            html = await (await item.getType("text/html")).text();
            sawHtml = true;
          }
          if (item.types.includes("text/plain")) {
            text = await (await item.getType("text/plain")).text();
            sawText = true;
          }
        }
        if (!sawText) {
          try {
            text = await clip.readText();
            sawText = true;
          } catch {
            text = this.#text;
          }
        }
        return { html: sawHtml ? html : this.#html, text: sawText ? text : this.#text };
      } catch {
        // Fall through to plain text.
      }
    }
    try {
      return { html: this.#html, text: await clip.readText() };
    } catch {
      return { html: this.#html, text: this.#text };
    }
  }
}

export default Clipboard;
