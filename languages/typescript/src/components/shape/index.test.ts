// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlHarness, PROBE_HANDLER } from "../../interfaces/ui.testkit.js";
import { UiMemory } from "../ui-memory/index.js";
import { arcPath, Shape } from "./index.js";

type N = { tag: string; text?: string; attrs?: Record<string, string>; children?: N[] };
const svgOf = async (h: ReturnType<typeof controlHarness>, id: string) => ((await h.inspect(id))?.nodes as unknown as N[])[0] as N;
const body = (svg: N) => svg.children?.at(-1) as N;

test("shape: arc and pie paths go clockwise from 3 o'clock", () => {
  assert.equal(arcPath(0, 90, false), "M 100 50 A 50 50 0 0 1 50 100");
  assert.equal(arcPath(0, 270, true), "M 50 50 L 100 50 A 50 50 0 1 1 50 0 Z");
});

test("shape: rectangles, circles, and lines as SVG with brush and stroke", async () => {
  const h = controlHarness(UiMemory, [
    { id: "r", components: [{ key: "shape", type: Shape, props: { shape: "roundRect", fill: "#f00", stroke: "#000", strokeWidth: 2, radius: 6, dash: [4, 2], onClick: PROBE_HANDLER } }] },
    { id: "c", components: [{ key: "shape", type: Shape, props: { shape: "circle", fill: "#0f0" } }] },
    { id: "l", components: [{ key: "shape", type: Shape, props: { shape: "line", stroke: "#999" } }] },
  ]);
  await h.t.program.whenIdle();
  const r = body(await svgOf(h, "r"));
  assert.deepEqual([r.tag, r.attrs?.fill, r.attrs?.stroke, r.attrs?.rx, r.attrs?.["stroke-dasharray"]], ["rect", "#f00", "#000", "6", "4 2"]);
  const c = await svgOf(h, "c");
  assert.deepEqual([c.attrs?.preserveAspectRatio, body(c).tag, body(c).attrs?.r], ["xMidYMid meet", "circle", "50"]);
  assert.deepEqual([body(await svgOf(h, "l")).tag, body(await svgOf(h, "l")).attrs?.fill], ["line", "none"]);
  await h.dispatch("r", "click");
  assert.deepEqual(h.handled("onClick"), [{ sender: "r" }]);
});

test("shape: pie, path, text, gradients, and setProps", async () => {
  const h = controlHarness(UiMemory, [{ id: "s", components: [{ key: "shape", type: Shape, props: { shape: "pie", startAngle: -90, sweepAngle: 120, gradient: { from: "#fff", to: "#00f", angle: 90 } } }] }]);
  await h.t.program.whenIdle();
  let svg = await svgOf(h, "s");
  assert.equal(svg.children?.[0]?.tag, "defs");
  assert.equal(body(svg).attrs?.fill, "url(#pc-grad-s)");
  assert.match(body(svg).attrs?.d ?? "", /^M 50 50 L 50 0 A 50 50 0 0 1/);
  await h.call("s", "shape", "setProps", { shape: "path", path: "M0 0 L10 10", viewBox: "0 0 10 10", wrapMode: "stretch", gradient: null });
  svg = await svgOf(h, "s");
  assert.deepEqual([svg.attrs?.viewBox, svg.attrs?.preserveAspectRatio, body(svg).attrs?.d], ["0 0 10 10", "none", "M0 0 L10 10"]);
  await h.call("s", "shape", "setProps", { shape: "text", text: "FireMonkey", fontSize: 24, textAlign: "left", stroke: "", opacity: 0.5 });
  const el = await h.inspect("s");
  const text = body(((el?.nodes as unknown as N[])[0]) as N);
  assert.deepEqual([text.tag, text.text, text.attrs?.["font-size"], text.attrs?.["text-anchor"]], ["text", "FireMonkey", "24", "start"]);
  assert.equal(el?.style.opacity, "0.5");
  assert.equal(el?.attrs["aria-label"], "FireMonkey");
});
