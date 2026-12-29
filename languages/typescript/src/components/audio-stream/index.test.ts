// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { AudioStream, type StreamContext, type StreamReport } from "./index.js";
import { STREAM_PROCESSOR, STREAM_WORKLET_SOURCE } from "./worklet.js";

type Processor = { port: { onmessage: ((e: { data: unknown }) => void) | null }; process(inputs: unknown[], outputs: Float32Array[][]): boolean };
type ProcessorClass = new (options: { processorOptions: Record<string, unknown> }) => Processor;

/** The real processor code, run outside a browser. */
function loadProcessor(): ProcessorClass {
  let made: ProcessorClass | undefined;
  class AudioWorkletProcessor {
    port = { onmessage: null };
  }
  new Function("AudioWorkletProcessor", "registerProcessor", STREAM_WORKLET_SOURCE)(AudioWorkletProcessor, (name: string, type: ProcessorClass) => {
    assert.equal(name, STREAM_PROCESSOR);
    made = type;
  });
  return made as ProcessorClass;
}

function setup(props: Record<string, unknown> = {}, worklet = true) {
  const processors: Processor[] = [];
  const log: string[] = [];
  const ctx: StreamContext = {
    state: "suspended",
    sampleRate: 44100,
    destination: {},
    resume: async () => void (ctx.state = "running"),
    close: async () => void log.push("closed"),
    createGain: () => ({ gain: { value: 0 }, connect: () => undefined, disconnect: () => undefined }),
    ...(worklet ? { audioWorklet: { addModule: async (url: string) => void log.push(url.slice(0, 5)) } } : {}),
  };
  const createNode = (_: StreamContext, __: string, options: Record<string, unknown>) => {
    const p = new (loadProcessor())(options as { processorOptions: Record<string, unknown> });
    processors.push(p);
    return { connect: () => undefined, disconnect: () => undefined, port: { postMessage: (data: unknown) => p.port.onmessage?.({ data }) } };
  };
  const t = createTestProgram([{ id: "game", components: [{ key: "stream", type: AudioStream, props: { createContext: () => ctx, createNode, reportFrames: 4, onRunning: PROBE, ...props } }] }]);
  return { t, processors, log };
}
const S = { thing: "game", component: "stream" };
const soon = () => new Promise((resolve) => setTimeout(resolve, 5));
const play = (p: Processor, frames: number, channels = 2) => {
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  p.process([], [out]);
  return out.map((c) => [...c]);
};

test("audio-stream: samples posted to the port are played in order, and reported back", async () => {
  const { t, processors, log } = setup();
  await t.request(S, "open", { reply: t.replyTo("open") });
  const { port, sampleRate } = t.payloads("open")[0] as { port: MessagePort; sampleRate: number };
  assert.equal(sampleRate, 44100);
  assert.deepEqual(log, ["blob:"]);
  assert.deepEqual(t.payloads("onRunning"), [{ sender: "game", running: true }]);
  const reports: StreamReport[] = [];
  port.onmessage = (e) => void reports.push(e.data as StreamReport);
  port.postMessage(new Int16Array([16384, -16384, 8192, -8192, 0, 32767]));
  port.postMessage(new Float32Array([1, -1]));
  await soon();
  const p = processors[0] as Processor;
  assert.deepEqual(play(p, 2), [[0.5, 0.25], [-0.5, -0.25]]);
  const [left] = play(p, 4);
  assert.deepEqual(left, [0, 1, 0, 0], "a block that runs into the next, then silence");
  play(p, 4);
  await soon();
  assert.deepEqual(reports, [{ played: 2, queued: 2, gaps: 0 }, { played: 4, queued: 0, gaps: 1 }, { played: 4, queued: 0, gaps: 1 }]);
  port.close();
  t.program.end();
});

test("audio-stream: old samples are dropped past maxFrames, and flush drops all", async () => {
  const { t, processors } = setup({ channels: 1, maxFrames: 4 });
  await t.request(S, "open", { reply: t.replyTo("open") });
  const { port } = t.payloads("open")[0] as { port: MessagePort };
  port.postMessage(new Float32Array([1, 1, 1]));
  port.postMessage(new Float32Array([0.5, 0.5, 0.5]));
  await soon();
  assert.deepEqual(play(processors[0] as Processor, 2, 1), [[0.5, 0.5]]);
  port.postMessage("flush");
  await soon();
  assert.deepEqual(play(processors[0] as Processor, 2, 1), [[0, 0]]);
  port.close();
  t.program.end();
});

test("audio-stream: a page without worklets answers an error; opening again stops the old stream", async () => {
  const no = setup({}, false);
  await no.t.request(S, "open", { reply: no.t.replyTo("open") });
  assert.match(String(no.t.payloads("open")[0]?.error), /AudioWorklet/);
  const { t, processors } = setup();
  for (let i = 0; i < 2; i++) await t.request(S, "open", { reply: t.replyTo("open") });
  assert.equal((processors[0] as Processor).process([], [[new Float32Array(1)]]), false);
  assert.equal((processors[1] as Processor).process([], [[new Float32Array(1)]]), true);
  t.payloads("open").forEach((p) => (p.port as MessagePort).close());
});

test("audio-stream: the worklet can come from a file, for pages that forbid blob: scripts", async () => {
  const { t, log } = setup({ workletURL: "sound/worklet.js" });
  await t.request(S, "open", { reply: t.replyTo("opened") });
  assert.deepEqual([log, t.payloads("opened")[0]?.error], [["sound"], undefined]);
  (t.payloads("opened")[0]?.port as MessagePort).close();
});
