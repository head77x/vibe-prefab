// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";
import { assetUrls } from "../asset-library/index.js";

/**
 * Plays audio or video (FireMonkey's TMediaPlayer with TMediaPlayerControl, and VCL's TMediaPlayer). The
 * file is a URL or data: URL. Events report playing, pausing, the end, and the position as it moves.
 *
 * @tags ui, fmx, media
 */
export class MediaPlayer extends Component {
  /** File to play (FileName): a URL, a data: URL, or an "asset:<id>" reference resolved through assets. */
  src = "";
  kind: "video" | "audio" = "video";
  /** Show the platform's play / pause / seek bar. */
  controls = true;
  autoPlay = false;
  loop = false;
  /** 0 to 1. */
  volume = 1;
  muted = false;
  /** Sent on play and pause: { sender, time }. */
  onPlay: Handler | null = null;
  onPause: Handler | null = null;
  /** Sent at the end: { sender }. */
  onEnded: Handler | null = null;
  /** Sent as the position moves: { sender, time, duration }. */
  onTimeUpdate: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };
  /** The asset library that resolves "asset:<id>" files. */
  assets: Address | null = { thing: "assets", component: "assets" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);
  readonly #assets = assetUrls((to, action, payload) => this.send(to, action, payload), () => this.assets, (action) => this.replyTo(action));

  start(): void {
    this.#ui.mount("div", { class: "pc-media" });
    this.#draw();
    for (const event of ["play", "pause", "ended", "timeupdate"]) this.#ui.listen(event, this.#me(), "uiEvent", { selector: this.kind });
  }

  destroy(): void {
    this.#ui.media("stop");
  }

  play(): void {
    this.#ui.media("play");
  }

  pause(): void {
    this.#ui.media("pause");
  }

  /** Pause and go back to the start (Stop). */
  stop(): void {
    this.#ui.media("pause");
    this.#ui.media("seek", { time: 0 });
  }

  /** Go to a position in seconds (CurrentTime). */
  seek({ time }: { time: number }): void {
    this.#ui.media("seek", { time });
  }

  setVolume({ volume = this.volume, muted = this.muted }: { volume?: number; muted?: boolean }): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    this.#ui.media("volume", { volume: this.volume, muted });
  }

  /** Play another file (FileName := …). */
  load({ src, kind = this.kind }: { src: string; kind?: "video" | "audio" }): void {
    this.src = src;
    this.kind = kind;
    this.#draw();
  }

  /**
   * Answer the position.
   * @replies time: number - Seconds played.
   * @replies duration: number - Length in seconds.
   * @replies paused: boolean - Paused.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.#ui.media("state", reply ? { reply } : {});
  }

  /** From the asset library: the URL behind an "asset:<id>" file. */
  onAsset(answer: { urls?: Record<string, string> }): void {
    if (this.#assets.answer(answer)) this.#draw();
  }

  /** From the ui: media events. */
  uiEvent(e: UiEvent): void {
    const send = (to: Address, a: string, p: Record<string, unknown>) => this.send(to, a, p);
    const base = { sender: this.thingId };
    if (e.event === "play") fire(send, this.onPlay, "onPlay", { ...base, time: e.time ?? 0 });
    else if (e.event === "pause") fire(send, this.onPause, "onPause", { ...base, time: e.time ?? 0 });
    else if (e.event === "ended") fire(send, this.onEnded, "onEnded", base);
    else if (e.event === "timeupdate") fire(send, this.onTimeUpdate, "onTimeUpdate", { ...base, time: e.time ?? 0, duration: e.duration ?? 0 });
  }

  #draw(): void {
    const attrs: Record<string, string> = { src: this.#assets.url(this.src), preload: "metadata", style: "width:100%;height:100%;display:block" };
    if (this.controls) attrs.controls = "";
    if (this.autoPlay) attrs.autoplay = "";
    if (this.loop) attrs.loop = "";
    if (this.kind === "video") attrs.playsinline = "";
    this.#ui.content([{ tag: this.kind, attrs }]);
    this.#ui.media("volume", { volume: this.volume, muted: this.muted });
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default MediaPlayer;
