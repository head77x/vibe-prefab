// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { type Align, type Anchor, type Margins, uiClient } from "../../interfaces/ui.js";

/**
 * What every control has (Delphi's TControl, and FireMonkey's TControl): its parent control, position and
 * size, alignment (VCL and FMX aligns), margins and anchors, rotation, scale, and opacity, visibility,
 * enabled state, hint, and style overrides (Color, Font…). Put it on every control Thing together with the
 * component that says what the control is (button, edit, panel…). The ui element's id is the Thing id.
 *
 * @tags ui, control, vcl
 */
export class Control extends Component {
  /** Thing id of the parent control (a form, panel, tab page…); "" means the top level. */
  parent = "";
  /**
   * "none" keeps left/top/width/height; "top", "bottom", "left", "right", "client" dock inside the parent;
   * "center", "fit", "scale" (TScaledLayout), and "contents" are FireMonkey's.
   */
  align: Align = "none";
  /** Space kept around the control when it is aligned (FMX Margins). */
  margins: Margins = {};
  /** Edges kept for align "none" (Anchors). With "right", `right` is the distance to the right edge. */
  anchors: Anchor[] = ["left", "top"];
  right = 0;
  bottom = 0;
  /** Degrees, clockwise, around the center (FMX RotationAngle). */
  rotationAngle = 0;
  /** Size multiplier around the center (FMX Scale). */
  scale = 1;
  /** 0 (invisible, still taking space) to 1 (FMX Opacity). */
  opacity = 1;
  left = 0;
  top = 0;
  width = 120;
  height = 28;
  visible = true;
  enabled = true;
  /** Tooltip text. */
  hint = "";
  /** CSS overrides, such as { color: "#c00", "font-weight": "600", background: "#ffe" }. */
  style: Record<string, string> = {};
  /** Extra CSS classes (Tailwind utilities or app CSS) kept when the widget sets its own class. */
  className = "";
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.thingId);

  start(): void {
    this.send(this.ui, "setParent", { id: this.thingId, parent: this.parent || null });
    this.#layout();
    this.#ui.attrs({ title: this.hint || null, "aria-disabled": this.enabled ? null : "true", disabled: this.enabled ? null : "" });
    if (this.className) this.send(this.ui, "attrs", { id: this.thingId, attrs: {}, className: this.className });
    if (Object.keys(this.style).length > 0) this.#ui.style(this.style);
    if (this.rotationAngle !== 0 || this.scale !== 1 || this.opacity !== 1) this.#transform();
  }

  destroy(): void {
    this.#ui.unmount();
  }

  setBounds({ left = this.left, top = this.top, width = this.width, height = this.height }: { left?: number; top?: number; width?: number; height?: number }): void {
    Object.assign(this, { left, top, width: Math.max(0, width), height: Math.max(0, height) });
    this.#layout();
  }

  setAlign({ align }: { align: Align }): void {
    this.align = align;
    this.#layout();
  }

  setVisible({ visible }: { visible: boolean }): void {
    this.visible = visible;
    this.#layout();
  }

  show(): void {
    this.setVisible({ visible: true });
  }

  hide(): void {
    this.setVisible({ visible: false });
  }

  setEnabled({ enabled }: { enabled: boolean }): void {
    this.enabled = enabled;
    this.#ui.attrs({ "aria-disabled": enabled ? null : "true", disabled: enabled ? null : "" });
  }

  setParent({ parent }: { parent: string }): void {
    this.parent = parent;
    this.send(this.ui, "setParent", { id: this.thingId, parent: parent || null });
    this.#layout();
  }

  setMargins({ margins }: { margins: Margins }): void {
    this.margins = { ...margins };
    this.#layout();
  }

  setAnchors({ anchors, right = this.right, bottom = this.bottom }: { anchors: Anchor[]; right?: number; bottom?: number }): void {
    Object.assign(this, { anchors: [...anchors], right, bottom });
    this.#layout();
  }

  /** Change rotation, scale, or opacity (animations drive these). */
  setTransform({ rotationAngle = this.rotationAngle, scale = this.scale, opacity = this.opacity }: { rotationAngle?: number; scale?: number; opacity?: number }): void {
    Object.assign(this, { rotationAngle, scale, opacity: Math.max(0, Math.min(1, opacity)) });
    this.#transform();
  }

  setHint({ hint }: { hint: string }): void {
    this.hint = hint;
    this.#ui.attrs({ title: hint || null });
  }

  /** Replace the extra CSS classes on this control. */
  setClassName({ className }: { className: string }): void {
    this.className = className;
    this.send(this.ui, "attrs", { id: this.thingId, attrs: {}, className: className || null });
  }

  setStyle({ style }: { style: Record<string, string | null> }): void {
    for (const [k, v] of Object.entries(style)) {
      if (v === null) delete this.style[k];
      else this.style[k] = v;
    }
    this.#ui.style(style);
  }

  /** Answer the laid-out bounds, visibility, and value (asks the ui, which answers the reply directly). */
  getBounds({ reply }: { reply?: Reply }): void {
    if (reply) this.#ui.get(reply);
  }

  #layout(): void {
    this.send(this.ui, "layout", { id: this.thingId, align: this.align, left: this.left, top: this.top, width: this.width, height: this.height, visible: this.visible, margins: this.margins, anchors: this.anchors, right: this.right, bottom: this.bottom });
  }

  #transform(): void {
    // The CSS rotate and scale properties, so they do not clash with a scaled layout's transform.
    this.#ui.style({ rotate: this.rotationAngle ? `${this.rotationAngle}deg` : null, scale: this.scale !== 1 ? String(this.scale) : null, opacity: this.opacity !== 1 ? String(this.opacity) : null });
  }
}

export default Control;
