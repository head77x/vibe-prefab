import { UiDom } from "vibe-prefab/components/ui-dom/index.js";
import { use } from "vibe-prefab/framework/program.js";
import { createHelloProgram } from "../things.js";

// Host entry: choose the browser ui, then drive the Program.
const program = createHelloProgram({ ui: use("ui", UiDom, { root: document.getElementById("app") }) });

let last = performance.now();
const frame = (now: number) => {
  program.tick(Math.min((now - last) / 1000, 0.25));
  last = now;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
