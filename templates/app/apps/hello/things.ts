import { Button } from "vibe-prefab/components/button/index.js";
import { Control } from "vibe-prefab/components/control/index.js";
import { Label } from "vibe-prefab/components/label/index.js";
import { type ComponentSpec, Program, type ProgramOptions, use } from "vibe-prefab/framework/program.js";
import { ClickCounter } from "./components/click-counter/index.js";

export const COUNTER = { thing: "counter", component: "counter" } as const;

/**
 * The hello program: the same Things on every platform; only the ui component changes.
 *   ui        the ui implementation (ui-dom in the browser, ui-memory in tests)
 *   title     control · label
 *   add       control · button   (onClick → counter.increment)
 *   counter   counter (ClickCounter, this app's own component)
 */
export function createHelloProgram(options: { ui: ComponentSpec; program?: ProgramOptions }): Program {
  const program = new Program(options.program);
  program.addThing({ id: "ui", components: [options.ui] });
  program.addThing({ id: "title", components: [use("control", Control, { left: 16, top: 16, width: 280, height: 28 }), use("label", Label, { caption: "" })] });
  program.addThing({ id: "add", components: [use("control", Control, { left: 16, top: 52, width: 140, height: 32 }), use("button", Button, { caption: "Click me", onClick: { ...COUNTER, action: "increment" } })] });
  program.addThing({ id: "counter", components: [use("counter", ClickCounter, { label: { thing: "title", component: "label" } })] });
  return program;
}
