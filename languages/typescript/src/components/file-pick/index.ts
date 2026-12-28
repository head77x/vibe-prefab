// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

/** A chosen file, unread: the File itself reads from the person's disk when it is used. path is set for folders ("folder/sub/name"). */
export type PickedFile = { name: string; path: string; type: string; size: number; file: File };

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/**
 * Reads files the person chooses in a browser: opens the file chooser (pick), or reads a File from a drop (read).
 * Answers { name, type, size, data } with the content as a data: URL or as text, or { cancelled } / { error }.
 * pickFiles opens the chooser for several files or a whole folder and answers them unread, for files too large
 * to hold in memory (asset-library's importFiles takes them as they are).
 *
 * @platform browser
 * @tags file, import
 */
export class FilePick extends Component {
  /** The page; null means globalThis.document. */
  document: Document | null = null;
  /** Largest file pick and read accept, in bytes (pickFiles does not read the files and has no limit). */
  maxBytes = 10 * 1024 * 1024;

  /**
   * Open the file chooser for one file and answer its content.
   * @replies name: string - The file's name.
   * @replies type: string - Its MIME type.
   * @replies size: number - Its size in bytes.
   * @replies data: string - Its content, as a data: URL or as text.
   * @replies cancelled: boolean - True instead when the person chose nothing.
   * @replies error: string - Set instead when it is too large or cannot be read.
   */
  pick({ accept = "", as = "dataURL", reply }: { accept?: string; as?: "dataURL" | "text"; reply?: Reply }): void {
    this.#choose({ accept }, reply, ([file]) => this.read({ file: file as File, as, reply }));
  }

  /**
   * Open the file chooser for several files, or for a folder with everything in it, and answer the files unread.
   * accept filters what the chooser offers; for a folder it leaves out files with other extensions (".pk3,.zip").
   * @replies files: PickedFile[] - { name, path, type, size, file } for each file.
   * @replies cancelled: boolean - True instead when the person chose nothing.
   */
  pickFiles({ accept = "", folder = false, reply }: { accept?: string; folder?: boolean; reply?: Reply }): void {
    const endings = accept.split(",").map((a) => a.trim().toLowerCase()).filter((a) => a.startsWith("."));
    this.#choose({ accept: folder ? "" : accept, multiple: true, folder }, reply, (files) =>
      this.reply(reply, {
        files: files
          .filter((f) => !folder || endings.length === 0 || endings.some((e) => f.name.toLowerCase().endsWith(e)))
          .map((file): PickedFile => ({ name: file.name, path: file.webkitRelativePath || file.name, type: file.type, size: file.size, file })),
      }),
    );
  }

  /**
   * Read a File the program already has, such as one from a drop.
   * @replies name: string - The file's name.
   * @replies type: string - Its MIME type.
   * @replies size: number - Its size in bytes.
   * @replies data: string - Its content, as a data: URL or as text.
   * @replies error: string - Set instead when it is too large or cannot be read.
   */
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

  #choose({ accept, multiple = false, folder = false }: { accept: string; multiple?: boolean; folder?: boolean }, reply: Reply | undefined, chosen: (files: File[]) => void): void {
    const input = (this.document ?? globalThis.document).createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.webkitdirectory = folder;
    input.addEventListener("change", () => {
      const files = [...(input.files ?? [])];
      if (files.length > 0) chosen(files);
      else this.reply(reply, { cancelled: true });
    });
    input.addEventListener("cancel", () => this.reply(reply, { cancelled: true }));
    input.click();
  }
}

export default FilePick;
