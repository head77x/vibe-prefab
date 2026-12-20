// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/**
 * Reads files the person chooses in a browser: opens the file chooser (pick), or reads a File from a drop (read).
 * Answers { name, type, size, data } with the content as a data: URL or as text, or { cancelled } / { error }.
 */
export class FilePick extends Component {
  /** The page; null means globalThis.document. */
  document: Document | null = null;
  /** Largest file accepted, in bytes. */
  maxBytes = 10 * 1024 * 1024;

  pick({ accept = "", as = "dataURL", reply }: { accept?: string; as?: "dataURL" | "text"; reply?: Reply }): void {
    const doc = this.document ?? globalThis.document;
    const input = doc.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) this.read({ file, as, reply });
      else this.reply(reply, { cancelled: true });
    });
    input.addEventListener("cancel", () => this.reply(reply, { cancelled: true }));
    input.click();
  }

  read({ file, as = "dataURL", reply }: { file: Blob & { name?: string }; as?: "dataURL" | "text"; reply?: Reply }): void {
    if (file.size > this.maxBytes) return this.reply(reply, { error: `The file is larger than ${Math.round(this.maxBytes / 1024 / 1024)} MB.` });
    this.defer(
      (async () => {
        const data =
          as === "text" ? await file.text() : `data:${file.type || "application/octet-stream"};base64,${toBase64(new Uint8Array(await file.arrayBuffer()))}`;
        this.reply(reply, { name: file.name ?? "", type: file.type, size: file.size, data });
      })().catch((failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) })),
    );
  }
}

export default FilePick;
