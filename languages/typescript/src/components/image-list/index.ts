// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

/**
 * Named pictures shared by controls (Delphi's TImageList and TImageCollection). Buttons and images take
 * their picture from it by name (images + imageName); others ask with get.
 *
 * @tags system, vcl, win32
 */
export class ImageList extends Component {
  /** Picture source (URL, data: URL, or emoji text) by name. */
  images: Record<string, string> = {};

  add({ name, src }: { name: string; src: string }): void {
    this.images[name] = src;
  }

  remove({ name }: { name: string }): void {
    delete this.images[name];
  }

  /**
   * Answer one picture.
   * @replies name: string - The name.
   * @replies src: string - Its source.
   */
  get({ name, reply }: { name: string; reply?: Reply }): void {
    const src = this.images[name];
    this.reply(reply, src === undefined ? { error: `no image "${name}"` } : { name, src });
  }

  /**
   * Answer every name.
   * @replies names: string[] - The names, in order added.
   */
  list({ reply }: { reply?: Reply }): void {
    this.reply(reply, { names: Object.keys(this.images) });
  }
}

export default ImageList;
