// SPDX-License-Identifier: Apache-2.0
// The page browser-io.smoke.mjs drives: the components whose work only a real browser can do (files on disk,
// downloads, file choosing, captured input, streamed sound), and window.ask to talk to them.
import { AssetLibrary } from "../../languages/typescript/src/components/asset-library/index.js";
import { AudioStream, type StreamReport } from "../../languages/typescript/src/components/audio-stream/index.js";
import { FilePick } from "../../languages/typescript/src/components/file-pick/index.js";
import { HttpFetch } from "../../languages/typescript/src/components/http-fetch/index.js";
import { InputCapture } from "../../languages/typescript/src/components/input-capture/index.js";
import { StorageOpfs } from "../../languages/typescript/src/components/storage-opfs/index.js";
import type { Payload } from "../../languages/typescript/src/framework/component.js";
import { Probe } from "../../languages/typescript/src/framework/testing.js";
import { Program, use } from "../../languages/typescript/src/framework/program.js";

const heard: { action: string; payload: Payload }[] = [];
const probe = (action: string) => ({ thing: "page", component: "probe", action });
const errors: string[] = [];
const program = new Program({ onError: (error) => void errors.push(String(error)) });
program.addThing({
  id: "page",
  components: [
    use("probe", Probe, { received: heard }),
    use("http", HttpFetch),
    use("storage", StorageOpfs, { directory: "smoke" }),
    use("assets", AssetLibrary, { storage: { component: "storage" }, chunkSize: 1024 * 1024 }),
    use("pick", FilePick),
    use("stream", AudioStream, { onRunning: probe("onRunning") }),
    use("capture", InputCapture, { selector: "#game", onKey: probe("onKey"), onMove: probe("onMove"), onButton: probe("onButton"), onCapture: probe("onCapture") }),
  ],
});

let asked = 0;
const ask = (component: string, action: string, payload: Payload = {}): Promise<Payload> => {
  const name = `answer${++asked}`;
  program.send({ thing: "page", component }, action, { ...payload, reply: { to: { thing: "page", component: "probe" }, action: name } });
  return new Promise((resolve) => {
    const look = () => {
      const found = heard.find((h) => h.action === name);
      found ? resolve(found.payload) : setTimeout(look, 5);
    };
    look();
  });
};

/** Bytes that differ everywhere, the same every time. */
const noise = (n: number, seed: number) => {
  const words = new Uint32Array(Math.ceil(n / 4));
  let x = seed || 1;
  for (let i = 0; i < words.length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    words[i] = x;
  }
  return new Uint8Array(words.buffer, 0, n);
};
const sha256 = async (data: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");

document.getElementById("import")?.addEventListener("click", () => {
  void ask("pick", "pickFiles", { accept: ".pak" }).then(async ({ files }) => {
    Object.assign(window, { imported: await ask("assets", "importFiles", { files, keepUnlisted: true }) });
  });
});
document.getElementById("game")?.addEventListener("click", () => program.send({ thing: "page", component: "capture" }, "capture"));

Object.assign(window, {
  ask,
  noise,
  sha256,
  heard,
  errors,
  /** The SHA-256 of a saved copy, read through the Blob a Worker would get. */
  async savedHash(id: string) {
    const { blobs } = (await ask("assets", "blobs", { ids: [id] })) as { blobs: Record<string, Blob> };
    return blobs[id] ? sha256(await blobs[id].arrayBuffer()) : null;
  },
  /** Play a tone for a while and answer the last report. */
  async playTone(ms: number) {
    const { port, sampleRate, error } = (await ask("stream", "open")) as { port: MessagePort; sampleRate: number; error?: string };
    if (error) return { error };
    let last: StreamReport = { played: 0, queued: 0, gaps: 0 };
    let phase = 0;
    const more = () => {
      const block = new Int16Array(2 * 1024);
      for (let i = 0; i < block.length; i++) block[i] = 3000 * Math.sin(((phase + (i >> 1)) / sampleRate) * 2 * Math.PI * 440);
      phase += 1024;
      port.postMessage(block, [block.buffer]);
    };
    for (let i = 0; i < 8; i++) more();
    port.onmessage = (e) => {
      last = e.data as StreamReport;
      for (let q = last.queued; q < 8192; q += 1024) more();
    };
    await new Promise((resolve) => setTimeout(resolve, ms));
    return { ...last, sampleRate };
  },
});
