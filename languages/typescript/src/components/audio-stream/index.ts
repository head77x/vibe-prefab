// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { STREAM_PROCESSOR, STREAM_WORKLET_SOURCE } from "./worklet.js";

export type { StreamBlock, StreamReport } from "./worklet.js";

type NodeLike = { connect(to: unknown): unknown; disconnect(): void };
type WorkletNodeLike = NodeLike & { port: { postMessage(message: unknown, transfer?: unknown[]): void } };
/** The parts of an AudioContext this component uses, so tests can pass a stand-in. */
export type StreamContext = {
  state: string;
  sampleRate: number;
  destination: unknown;
  resume(): Promise<void>;
  close(): Promise<void>;
  createGain(): NodeLike & { gain: { value: number } };
  audioWorklet?: { addModule(url: string): Promise<void> };
};

/**
 * Plays sound that a program makes itself as it goes, such as a game engine's mixer, an emulator, or a decoder
 * (audio-webaudio plays finished clips instead). open answers a MessagePort: whoever has it posts blocks of
 * interleaved samples (Int16Array, or Float32Array from -1 to 1) and gets { played, queued, gaps } back in frames
 * about every reportFrames frames. The port can be handed to a Worker, so the samples never pass through the page's
 * thread. Send a little more whenever queued falls below the delay you want; posting "flush" drops what waits.
 * Browsers start audio only after a user gesture, so the output resumes on the first pointer or key press.
 *
 * @platform browser
 * @tags audio, stream, game
 */
export class AudioStream extends Component {
  /** Channels in the samples (interleaved). */
  channels = 2;
  /** Samples per second; 0 takes the audio device's own rate, which sounds best. */
  sampleRate = 0;
  /** Output volume, 0 to 1. */
  volume = 1;
  /** Frames between two reports to the sender. */
  reportFrames = 512;
  /** Most frames kept waiting; older ones are dropped, so a page that was asleep does not play stale sound. */
  maxFrames = 48000;
  /** Sent when the output starts or stops running: { sender, running }. */
  onRunning: Handler | null = null;
  /** Address of a file with STREAM_WORKLET_SOURCE (worklet.ts), for pages whose policy forbids scripts from blob: URLs; "" makes a blob: URL. */
  workletURL = "";
  /** Makes the audio context; null uses the browser's AudioContext. */
  createContext: ((options: { sampleRate?: number; latencyHint: string }) => StreamContext) | null = null;
  /** Makes the worklet node; null uses the browser's AudioWorkletNode. Tests pass a fake. */
  createNode: ((context: StreamContext, name: string, options: Record<string, unknown>) => WorkletNodeLike) | null = null;

  #ctx: StreamContext | null = null;
  #gain: (NodeLike & { gain: { value: number } }) | null = null;
  #node: WorkletNodeLike | null = null;
  #running = false;
  readonly #unlock = (): void => {
    const ctx = this.#ctx;
    if (ctx && ctx.state !== "running") void ctx.resume().then(() => this.#report(), () => undefined);
  };

  start(): void {
    const doc = globalThis.document;
    for (const type of ["pointerdown", "keydown"]) doc?.addEventListener(type, this.#unlock, { capture: true });
  }

  destroy(): void {
    const doc = globalThis.document;
    for (const type of ["pointerdown", "keydown"]) doc?.removeEventListener(type, this.#unlock, { capture: true });
    this.close();
  }

  /**
   * Open the output and get the port to send samples to. Opening again ends the port before.
   * @replies port: MessagePort - Post sample blocks here; its messages are { played, queued, gaps }.
   * @replies sampleRate: number - Frames per second the samples must have.
   * @replies running: boolean - False while the browser waits for a user gesture.
   * @replies error: string - Set instead when this page cannot play streams.
   */
  open({ reply }: { reply?: Reply }): void {
    this.defer(
      this.#open().then(
        (answer) => this.reply(reply, answer),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  /** Stop the sound and free the output. */
  close(): void {
    this.#stopNode();
    void this.#ctx?.close().catch(() => undefined);
    this.#ctx = null;
    this.#gain = null;
    this.#report();
  }

  /** Set the output volume (0 to 1). */
  setVolume({ volume }: { volume: number }): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.#gain) this.#gain.gain.value = this.volume;
  }

  async #open(): Promise<Record<string, unknown>> {
    if (!this.#ctx) {
      const make = this.createContext ?? ((options) => new (globalThis as unknown as { AudioContext: new (o: object) => StreamContext }).AudioContext(options));
      const ctx = make({ latencyHint: "interactive", ...(this.sampleRate > 0 ? { sampleRate: this.sampleRate } : {}) });
      if (!ctx.audioWorklet) {
        void ctx.close().catch(() => undefined);
        throw new Error("This page cannot play streams (AudioWorklet needs a page served over https or from this computer).");
      }
      this.#ctx = ctx;
      const url = this.workletURL || URL.createObjectURL(new Blob([STREAM_WORKLET_SOURCE], { type: "text/javascript" }));
      try {
        await ctx.audioWorklet.addModule(url);
      } catch (failure) {
        if (this.#ctx === ctx) this.#ctx = null;
        void ctx.close().catch(() => undefined);
        throw failure;
      } finally {
        if (!this.workletURL) URL.revokeObjectURL(url);
      }
      if (this.#ctx !== ctx) throw new Error("closed while opening");
      this.#gain = ctx.createGain();
      this.#gain.gain.value = this.volume;
      this.#gain.connect(ctx.destination);
    }
    const ctx = this.#ctx;
    this.#stopNode();
    const channels = Math.max(1, Math.round(this.channels));
    const make = this.createNode ?? ((context, name, options) => new (globalThis as unknown as { AudioWorkletNode: new (c: unknown, n: string, o: object) => WorkletNodeLike }).AudioWorkletNode(context, name, options));
    this.#node = make(ctx, STREAM_PROCESSOR, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [channels], processorOptions: { channels, reportFrames: this.reportFrames, maxFrames: this.maxFrames } });
    this.#node.connect(this.#gain);
    const { port1, port2 } = new MessageChannel();
    this.#node.port.postMessage({ port: port1 }, [port1]);
    // Works when the page has already been clicked; otherwise the next click does it.
    void ctx.resume().then(() => this.#report(), () => undefined);
    this.#report();
    return { port: port2, sampleRate: ctx.sampleRate, running: ctx.state === "running" };
  }

  #stopNode(): void {
    this.#node?.port.postMessage("stop");
    this.#node?.disconnect();
    this.#node = null;
  }

  #report(): void {
    const running = this.#ctx?.state === "running";
    if (running === this.#running) return;
    this.#running = running;
    fire((to, a, p) => this.send(to, a, p), this.onRunning, "onRunning", { sender: this.thingId, running });
  }
}

export default AudioStream;
