// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type ResolvedAddress } from "../../framework/component.js";
import { fire, type Handler, type UiNode, uiClient } from "../../interfaces/ui.js";

export type ShapeKind = "rectangle" | "roundRect" | "ellipse" | "circle" | "square" | "line" | "frame" | "arc" | "pie" | "path" | "text";
/** A linear gradient fill (TBrush with Kind = Gradient): from one color to another, at an angle in degrees (0 = left to right). */
export type Gradient = { from: string; to: string; angle?: number };

/** A point on an ellipse in the 0-100 box, at an angle in degrees (0 = 3 o'clock, clockwise like FMX). */
const at = (deg: number): [number, number] => [50 + 50 * Math.cos((deg * Math.PI) / 180), 50 + 50 * Math.sin((deg * Math.PI) / 180)];
const n = (v: number) => Number(v.toFixed(3));

/** The SVG path of an arc (or a pie slice with center) from startAngle, sweeping sweepAngle degrees. */
export function arcPath(startAngle: number, sweepAngle: number, pie: boolean): string {
  const sweep = Math.max(-359.99, Math.min(359.99, sweepAngle));
  const [x1, y1] = at(startAngle);
  const [x2, y2] = at(startAngle + sweep);
  const large = Math.abs(sweep) > 180 ? 1 : 0;
  const dir = sweep >= 0 ? 1 : 0;
  const arc = `M ${n(x1)} ${n(y1)} A 50 50 0 ${large} ${dir} ${n(x2)} ${n(y2)}`;
  return pie ? `M 50 50 L ${n(x1)} ${n(y1)} A 50 50 0 ${large} ${dir} ${n(x2)} ${n(y2)} Z` : arc;
}

/**
 * A vector shape (Delphi's TShape and TBevel; FireMonkey's TRectangle, TRoundRect, TEllipse, TCircle,
 * TLine, TArc, TPie, TPath, and TText). Fill (Brush) is a color or a linear gradient; stroke (Stroke) has a
 * color, width, and dash. Arcs and pies go from startAngle through sweepAngle degrees, clockwise from 3
 * o'clock. A path is SVG path data in a 0-100 box (or its own viewBox).
 *
 * @tags ui, control, vcl, additional, fmx
 */
export class Shape extends Component {
  shape: ShapeKind = "rectangle";
  /** Fill color (Brush.Color); "" means none. */
  fill = "#ffffff";
  /** A gradient fill instead of the color, or null. */
  gradient: Gradient | null = null;
  /** Outline color (Stroke.Color); "" means none. */
  stroke = "#1b1b1b";
  /** Outline width in px (Stroke.Thickness). */
  strokeWidth = 1;
  /** Dash pattern in px, such as [6, 3] (Stroke.Dash); empty is solid. */
  dash: number[] = [];
  /** Corner radius in px (roundRect, XRadius / YRadius). */
  radius = 8;
  /** 0 (transparent) to 1. */
  opacity = 1;
  /** Arc / pie start, degrees clockwise from 3 o'clock (StartAngle). */
  startAngle = 0;
  /** Arc / pie length in degrees (EndAngle in FMX is the sweep). */
  sweepAngle = 90;
  /** SVG path data (TPath.Data), in viewBox units. */
  path = "M 10 90 L 50 10 L 90 90 Z";
  viewBox = "0 0 100 100";
  /** "fit" keeps the path's proportions, "stretch" fills the bounds (TPath.WrapMode). */
  wrapMode: "fit" | "stretch" = "fit";
  /** TText: the text, its size in px, weight, and horizontal alignment. */
  text = "";
  fontSize = 16;
  fontWeight = "400";
  textAlign: "left" | "center" | "right" = "center";
  /** Sent on click: { sender }. */
  onClick: Handler | null = null;
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.#ui.mount("div", { class: "pc-shape", role: "img" });
    this.#draw();
    if (this.onClick) this.#ui.listen("click", this.#me(), "uiEvent");
  }

  /** Change any of the shape's properties (shape, fill, gradient, stroke, strokeWidth, dash, radius, opacity, angles, path, text…). */
  setProps(props: Partial<Pick<Shape, "shape" | "fill" | "gradient" | "stroke" | "strokeWidth" | "dash" | "radius" | "opacity" | "startAngle" | "sweepAngle" | "path" | "viewBox" | "wrapMode" | "text" | "fontSize" | "fontWeight" | "textAlign">>): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.#draw();
  }

  /** From the ui: a click. */
  uiEvent(): void {
    fire((to, a, p) => this.send(to, a, p), this.onClick, "onClick", { sender: this.thingId });
  }

  #draw(): void {
    const gradientId = `pc-grad-${this.thingId}`;
    const fillable = !["line", "arc", "frame"].includes(this.shape);
    const fill = !fillable ? "none" : this.gradient ? `url(#${gradientId})` : this.fill || "none";
    const paint: Record<string, string> = {
      fill,
      stroke: this.stroke && this.strokeWidth > 0 ? this.stroke : "none",
      "stroke-width": String(this.strokeWidth),
      "vector-effect": "non-scaling-stroke",
    };
    if (this.dash.length > 0) paint["stroke-dasharray"] = this.dash.join(" ");
    const half = this.strokeWidth / 2;
    let viewBox = "0 0 100 100";
    let aspect = "none";
    let body: UiNode;
    switch (this.shape) {
      case "rectangle":
      case "frame":
      case "roundRect":
        // Percent lengths keep the outline inside the bounds at any size.
        body = { tag: "rect", attrs: { ...paint, x: String(half), y: String(half), width: `calc(100% - ${this.strokeWidth}px)`, height: `calc(100% - ${this.strokeWidth}px)`, ...(this.shape === "roundRect" ? { rx: String(this.radius), ry: String(this.radius) } : {}) } };
        viewBox = "";
        break;
      case "square":
        aspect = "xMidYMid meet";
        body = { tag: "rect", attrs: { ...paint, x: "0", y: "0", width: "100", height: "100" } };
        break;
      case "circle":
        aspect = "xMidYMid meet";
        body = { tag: "circle", attrs: { ...paint, cx: "50", cy: "50", r: "50" } };
        break;
      case "ellipse":
        body = { tag: "ellipse", attrs: { ...paint, cx: "50", cy: "50", rx: "50", ry: "50" } };
        break;
      case "line":
        body = { tag: "line", attrs: { ...paint, x1: "0", y1: "50", x2: "100", y2: "50" } };
        break;
      case "arc":
      case "pie":
        body = { tag: "path", attrs: { ...paint, d: arcPath(this.startAngle, this.sweepAngle, this.shape === "pie") } };
        break;
      case "path":
        viewBox = this.viewBox;
        aspect = this.wrapMode === "fit" ? "xMidYMid meet" : "none";
        body = { tag: "path", attrs: { ...paint, d: this.path } };
        break;
      case "text": {
        const anchor = { left: "start", center: "middle", right: "end" }[this.textAlign];
        const x = { left: "0", center: "50%", right: "100%" }[this.textAlign];
        body = { tag: "text", attrs: { ...paint, fill: this.gradient ? `url(#${gradientId})` : this.fill || "currentColor", stroke: this.stroke && this.strokeWidth > 0 ? this.stroke : "none", x, y: "50%", "text-anchor": anchor, "dominant-baseline": "central", "font-size": String(this.fontSize), "font-weight": this.fontWeight, "paint-order": "stroke" }, text: this.text };
        viewBox = "";
        break;
      }
    }
    const defs: UiNode[] = this.gradient
      ? [{ tag: "defs", children: [{ tag: "linearGradient", attrs: { id: gradientId, gradientTransform: `rotate(${this.gradient.angle ?? 0} 0.5 0.5)` }, children: [{ tag: "stop", attrs: { offset: "0", "stop-color": this.gradient.from } }, { tag: "stop", attrs: { offset: "1", "stop-color": this.gradient.to } }] }] }]
      : [];
    const svg: Record<string, string> = { width: "100%", height: "100%", overflow: "visible", style: "display:block", "aria-hidden": "true" };
    if (viewBox) Object.assign(svg, { viewBox, preserveAspectRatio: aspect });
    this.#ui.attrs({ "aria-label": this.shape === "text" ? this.text : this.shape, "data-shape": this.shape });
    this.#ui.style({ opacity: this.opacity !== 1 ? String(this.opacity) : null });
    this.#ui.content([{ tag: "svg", attrs: svg, children: [...defs, body] }]);
  }

  #me(): ResolvedAddress {
    return { thing: this.thingId, component: this.componentKey };
  }
}

export default Shape;
