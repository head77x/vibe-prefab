// SPDX-License-Identifier: Apache-2.0
/**
 * The AudioWorklet processor audio-stream plays through: a queue of sample blocks that arrive on a MessagePort,
 * read at the audio device's pace. It answers how much it has played and still holds, so the sender knows when to
 * send more. The code is a string because it is loaded from a blob: URL: a single-HTML app has no second file.
 */
export const STREAM_PROCESSOR = "vibe-prefab-stream";

/** From the sender: interleaved samples (16-bit, or floats from -1 to 1), or "flush" to drop what waits. */
export type StreamBlock = Int16Array | Float32Array | "flush";
/** From the processor, about every reportFrames frames: frames played, frames still queued, and gaps so far. */
export type StreamReport = { played: number; queued: number; gaps: number };

export const STREAM_WORKLET_SOURCE = `"use strict";
class Stream extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.channels = processorOptions.channels;
    this.every = processorOptions.reportFrames;
    this.most = processorOptions.maxFrames;
    this.blocks = [];
    this.at = 0;
    this.queued = 0;
    this.played = 0;
    this.gaps = 0;
    this.playing = false;
    this.next = 0;
    this.out = null;
    this.port.onmessage = ({ data }) => {
      if (data === "stop") { this.stopped = true; return; }
      this.out = data.port;
      this.out.onmessage = ({ data: block }) => {
        if (block === "flush") { this.blocks = []; this.at = 0; this.queued = 0; this.playing = false; return; }
        this.blocks.push(block);
        this.queued += block.length / this.channels;
        while (this.queued > this.most && this.blocks.length > 1) {
          this.queued -= this.blocks[0].length / this.channels - this.at;
          this.at = 0;
          this.blocks.shift();
        }
      };
    };
  }
  process(_, [output]) {
    if (this.stopped) return false;
    const frames = output[0].length;
    let i = 0;
    while (i < frames && this.blocks.length > 0) {
      const block = this.blocks[0];
      const scale = block instanceof Int16Array ? 1 / 32768 : 1;
      const left = block.length / this.channels - this.at;
      const n = Math.min(left, frames - i);
      for (let c = 0; c < output.length; c++) {
        const from = Math.min(c, this.channels - 1);
        const to = output[c];
        for (let k = 0, s = this.at * this.channels + from; k < n; k++, s += this.channels) to[i + k] = block[s] * scale;
      }
      i += n;
      if (n === left) { this.blocks.shift(); this.at = 0; } else this.at += n;
    }
    this.queued -= i;
    this.played += i;
    if (i > 0) this.playing = true;
    if (i < frames && this.playing) { this.gaps++; this.playing = false; }
    this.next -= frames;
    if (this.out && this.next <= 0) {
      this.next = this.every;
      this.out.postMessage({ played: this.played, queued: this.queued, gaps: this.gaps });
    }
    return true;
  }
}
registerProcessor("vibe-prefab-stream", Stream);
`;
