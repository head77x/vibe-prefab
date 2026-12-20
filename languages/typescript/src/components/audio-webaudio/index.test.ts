// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runAudioConformance } from "../../interfaces/audio.testkit.js";
import { type AudioContextLike, type AudioNodeLike, AudioWebaudio } from "./index.js";

/** A stand-in AudioContext that records the node graph instead of making sound. */
export function fakeAudioContext() {
  const nodes: (AudioNodeLike & { kind: string; out: unknown[]; [k: string]: unknown })[] = [];
  const param = (value = 0) => ({ value });
  const node = (kind: string, extra: Record<string, unknown> = {}) => {
    const n = {
      kind,
      out: [] as unknown[],
      connect(to: unknown) {
        n.out.push(to);
        return to;
      },
      disconnect() {
        n.out = [];
      },
      ...extra,
    };
    nodes.push(n as never);
    return n as never;
  };
  const buffer = (duration: number) => ({ duration, getChannelData: () => new Float32Array(Math.max(1, Math.floor(duration * 100))) });
  const started: { loop: boolean; rate: number; offset: number }[] = [];
  const ctx: AudioContextLike = {
    state: "suspended",
    currentTime: 0,
    sampleRate: 100,
    destination: node("destination"),
    resume: async () => void (ctx.state = "running"),
    close: async () => void (ctx.state = "closed"),
    decodeAudioData: async () => buffer(2),
    createBuffer: (_c, length, rate) => buffer(length / rate),
    createBufferSource: () => {
      const n = node("source", { buffer: null, loop: false, playbackRate: param(1), onended: null, stopped: false });
      return Object.assign(n, {
        start(_when?: number, offset = 0) {
          started.push({ loop: (n as { loop: boolean }).loop, rate: (n as { playbackRate: { value: number } }).playbackRate.value, offset });
        },
        stop() {
          (n as { stopped: boolean }).stopped = true;
        },
      });
    },
    createGain: () => node("gain", { gain: param(1) }),
    createStereoPanner: () => node("panner", { pan: param(0) }),
    createBiquadFilter: () => node("biquad", { type: "lowpass", frequency: param(350), Q: param(1) }),
    createDelay: () => node("delay", { delayTime: param(0) }),
    createWaveShaper: () => node("shaper", { curve: null }),
    createConvolver: () => node("convolver", { buffer: null }),
  };
  return { ctx, nodes, started };
}

runAudioConformance("audio-webaudio", AudioWebaudio, () => ({ createContext: () => fakeAudioContext().ctx }));

const settle = () => new Promise((r) => setTimeout(r, 5));

test("audio-webaudio: sources become clip → filters → gain → pan → group chains, and play, pause, resume", async () => {
  const f = fakeAudioContext();
  const t = createTestProgram([{ id: "audio", components: [{ key: "audio", type: AudioWebaudio, props: { createContext: () => f.ctx } }] }]);
  const A = { thing: "audio", component: "audio" };
  t.program.tick(0);
  const filters = [{ kind: "lowpass", cutoff: 800 }, { kind: "echo", delay: 0.3, decay: 0.4 }, { kind: "distortion", level: 0.5 }];
  t.program.send(A, "setSource", { source: { id: "engine", clip: "data:audio/wav;base64,AAAA", loop: true, pitch: 1.5, filters, spatialBlend: 1, minDistance: 1, maxDistance: 11, rolloff: "linear", position: [6, 0, 0] } });
  t.program.send(A, "play", { id: "engine" });
  await t.program.whenIdle();
  await settle();
  t.program.tick(0.1);
  assert.deepEqual(f.started, [{ loop: true, rate: 1.5, offset: 0 }]);
  const biquad = f.nodes.find((n) => n.kind === "biquad") as unknown as { frequency: { value: number } };
  assert.equal(biquad.frequency.value, 800);
  assert.equal((f.nodes.find((n) => n.kind === "delay") as unknown as { delayTime: { value: number } }).delayTime.value, 0.3);
  assert.ok((f.nodes.find((n) => n.kind === "shaper") as unknown as { curve: Float32Array }).curve.length > 0);
  const panner = f.nodes.find((n) => n.kind === "panner") as unknown as { pan: { value: number } };
  assert.ok(panner.pan.value > 0.99, "the engine is to the right");
  const source = f.nodes.find((n) => n.kind === "source") as unknown as { stopped: boolean; out: unknown[] };
  assert.equal(source.out[0], biquad, "the clip feeds the first filter");
  t.program.send(A, "pause", { id: "engine" });
  await t.program.whenIdle();
  assert.equal(source.stopped, true);
  t.program.tick(0.1);
  t.program.send(A, "resume", { id: "engine" });
  await t.program.whenIdle();
  await settle();
  assert.equal(f.started.length, 2);
  assert.ok(Math.abs((f.started[1]?.offset ?? 0) - 0.15) < 1e-9, "resumes where it paused (0.1 s at pitch 1.5)");
});

test("audio-webaudio: reverb zones set the room's wet level, and output resumes on a user gesture", async () => {
  const f = fakeAudioContext();
  const t = createTestProgram([{ id: "audio", components: [{ key: "audio", type: AudioWebaudio, props: { createContext: () => f.ctx } }] }]);
  const A = { thing: "audio", component: "audio" };
  t.program.tick(0);
  t.program.send(A, "setSource", { source: { id: "drip", clip: "data:audio/wav;base64,AAAA" } });
  t.program.send(A, "setReverbZone", { zone: { id: "cave", position: [0, 0, 0], minDistance: 5, maxDistance: 10, decay: 3, wet: 0.6 } });
  await t.program.whenIdle();
  t.program.tick(0.1);
  const convolver = f.nodes.find((n) => n.kind === "convolver") as unknown as { buffer: { duration: number }; out: { gain: { value: number } }[] };
  assert.equal(convolver.buffer.duration, 3);
  assert.equal(convolver.out[0]?.gain.value, 0.6);
  await f.ctx.resume();
  await t.request(A, "getStats", { reply: t.replyTo("stats") });
  assert.equal((t.payloads("stats")[0] as { running: boolean }).running, true);
});
