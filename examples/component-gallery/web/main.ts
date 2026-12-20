// SPDX-License-Identifier: Apache-2.0
import { Print } from "../../../languages/typescript/src/components/print/index.js";
import { RendererThree } from "../../../languages/typescript/src/components/renderer-three/index.js";
import { UiDom } from "../../../languages/typescript/src/components/ui-dom/index.js";
import { use } from "../../../languages/typescript/src/framework/program.js";
import { createGalleryProgram } from "../things.js";

// Host entry: choose the browser ui and printer, then drive the Program (the timer needs ticks).
const program = createGalleryProgram({
  ui: use("ui", UiDom, { root: document.getElementById("app") }),
  printer: use("print", Print),
  // three.js draws the FMX tab's 3D scene inside the fmxViewport control (TViewport3D).
  renderer: use("renderer", RendererThree, { containerSelector: '[data-ui-id="fmxViewport"]' }),
});
(globalThis as unknown as { gallery: typeof program }).gallery = program;

let last = performance.now();
const frame = (now: number) => {
  program.tick(Math.min((now - last) / 1000, 0.25));
  last = now;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
