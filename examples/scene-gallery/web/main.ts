// SPDX-License-Identifier: Apache-2.0
import { AudioWebaudio } from "../../../languages/typescript/src/components/audio-webaudio/index.js";
import { InputKeyboard } from "../../../languages/typescript/src/components/input-keyboard/index.js";
import { RendererThree } from "../../../languages/typescript/src/components/renderer-three/index.js";
import { UiDom } from "../../../languages/typescript/src/components/ui-dom/index.js";
import { use } from "../../../languages/typescript/src/framework/program.js";
import { createSceneProgram } from "../things.js";

// Host entry: the page's ui, three.js drawing in the "view" control, the keyboard, and Web Audio; then tick.
const program = createSceneProgram({
  ui: use("ui", UiDom, { root: document.getElementById("app") }),
  renderer: use("renderer", RendererThree, { containerSelector: '[data-ui-id="view"]' }),
  input: use("input", InputKeyboard, { target: window }),
  audio: use("audio", AudioWebaudio),
});
(globalThis as unknown as { scenes: typeof program }).scenes = program;

let last = performance.now();
const frame = (now: number) => {
  program.tick(Math.min((now - last) / 1000, 0.1));
  last = now;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
