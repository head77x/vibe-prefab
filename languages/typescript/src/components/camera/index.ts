// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";

/**
 * Sets the renderer's camera and background color (like a Unity Camera with a clear color), at start and on setView.
 * @tags rendering, camera
 */
export class Camera extends Component {
  kind: "perspective" | "orthographic" = "perspective";
  /** Vertical field of view in degrees (perspective). */
  fov = 50;
  /** Visible height in world units (orthographic). */
  height = 20;
  position: [number, number, number] = [0, 0, 20];
  target: [number, number, number] = [0, 0, 0];
  background = "#000000";
  renderer: Address = { thing: "screen", component: "renderer" };

  start(): void {
    this.#apply();
  }

  /** Change the view (any of kind, fov, height, position, target, background) — for cutting between shots. */
  setView(view: { kind?: "perspective" | "orthographic"; fov?: number; height?: number; position?: [number, number, number]; target?: [number, number, number]; background?: string }): void {
    for (const [k, v] of Object.entries(view)) if (v !== undefined) Object.assign(this, { [k]: v });
    this.#apply();
  }

  /**
   * Answer where the camera is and looks (for LOD, billboards, follow cameras).
   * @replies position: [number, number, number] - Camera position.
   * @replies target: [number, number, number] - The point it looks at.
   * @replies kind: string - perspective or orthographic.
   */
  getView({ reply }: { reply?: Reply }): void {
    this.reply(reply, { kind: this.kind, position: [...this.position], target: [...this.target], fov: this.fov, height: this.height });
  }

  #apply(): void {
    const camera =
      this.kind === "perspective"
        ? { kind: "perspective", fov: this.fov, position: this.position, target: this.target }
        : { kind: "orthographic", height: this.height, position: this.position, target: this.target };
    this.send(this.renderer, "setCamera", { camera });
    this.send(this.renderer, "setBackground", { color: this.background });
  }
}

export default Camera;
