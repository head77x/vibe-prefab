// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { fire, type Handler, uiClient } from "../../interfaces/ui.js";

/**
 * The device camera shown in a control (FireMonkey's TCameraComponent, with its picture in the control).
 * open shows the live picture (Active := True), capture takes a photo as a data: URL (SampleBufferToBitmap),
 * and with an image component the photo goes straight into it. The page must be allowed to use the camera.
 *
 * @tags ui, fmx, camera, media
 */
export class DeviceCamera extends Component {
  /** "user" is the front camera, "environment" the back one (Kind: FrontCamera / BackCamera). */
  facing: "user" | "environment" = "user";
  /** Show the picture at start (Active). */
  active = false;
  /** An image component that receives each photo (its load action), or null. */
  image: Address | null = null;
  /** Sent when the camera shows: { sender }. */
  onOpen: Handler | null = null;
  /** Sent for each photo: { sender, src, width, height }. */
  onCapture: Handler | null = null;
  /** { sender, error }. */
  onError: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-camera" });
    this.#ui.content([{ tag: "video", attrs: { playsinline: "", muted: "", autoplay: "", style: "width:100%;height:100%;object-fit:cover;display:block;background:#000" } }]);
    if (this.active) this.open({});
  }

  destroy(): void {
    this.#ui.media("stop");
  }

  /** Show the camera, optionally switching between front and back. */
  open({ facing }: { facing?: "user" | "environment" }): void {
    if (facing) this.facing = facing;
    this.#ui.media("camera", { facing: this.facing, reply: this.replyTo("onOpened") });
  }

  /** Turn the camera off. */
  close(): void {
    this.#ui.media("stop");
  }

  /**
   * Take a photo.
   * @replies src: string - The photo as a data: URL.
   */
  capture({ reply }: { reply?: Reply }): void {
    this.#ui.media("capture", { reply: this.replyTo("onCaptured", reply ? { reply } : {}) });
  }

  /** From the ui: the camera is showing (or not). */
  onOpened({ error }: { ok?: boolean; error?: string }): void {
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    if (error) return fire(send, this.onError, "onError", { sender: this.thingId, error });
    fire(send, this.onOpen, "onOpen", { sender: this.thingId });
  }

  /** From the ui: the photo. */
  onCaptured({ src, width, height, error, context }: { src?: string; width?: number; height?: number; error?: string; context?: { reply?: Reply } }): void {
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    if (error || !src) {
      fire(send, this.onError, "onError", { sender: this.thingId, error: error ?? "no picture" });
      return this.reply(context?.reply, { error: error ?? "no picture" });
    }
    if (this.image) this.send(this.image, "load", { src });
    fire(send, this.onCapture, "onCapture", { sender: this.thingId, src, width, height });
    this.reply(context?.reply, { src, width, height });
  }
}

export default DeviceCamera;
