// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

type SystemClipboard = { writeText(text: string): Promise<void>; readText(): Promise<string> };

/**
 * Copies and pastes text (Delphi's Clipboard: AsText). It uses the system clipboard where the platform has
 * one and allows it, and otherwise keeps the text itself, so copy and paste still work inside the Program.
 *
 * @tags system, vcl
 */
export class Clipboard extends Component {
  /** Use the system clipboard when there is one; off keeps text inside the Program only. */
  system = true;

  #text = "";

  /**
   * Copy text.
   * @replies ok: boolean - Copied (also when only kept inside the Program).
   */
  setText({ text, reply }: { text: string; reply?: Reply }): void {
    this.#text = text;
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

  clear(): void {
    this.setText({ text: "" });
  }

  #clip(): SystemClipboard | undefined {
    return this.system ? (globalThis as { navigator?: { clipboard?: SystemClipboard } }).navigator?.clipboard : undefined;
  }
}

export default Clipboard;
