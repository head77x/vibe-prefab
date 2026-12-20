// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { type UiEvent, uiClient } from "../../interfaces/ui.js";
import type { Pose } from "../transform/index.js";

type V3 = [number, number, number];

/**
 * Drives a camera to follow or orbit a target (Cinemachine's follow and orbital cameras). "follow" keeps an
 * offset from the target (turned with the target's yaw when rotateWithTarget is on) and looks at it; "orbit"
 * circles the target (or center) at a yaw, pitch, and distance, turning by itself with autoRotate and by
 * dragging and wheeling on a view element. damping smooths the camera's movement (seconds; 0 snaps). Only an
 * active rig moves the camera, so several rigs can take turns (setActive).
 *
 * @tags camera, unity
 */
export class CameraRig extends Component {
  mode: "follow" | "orbit" = "follow";
  /** The target's transform (null: orbit center). */
  target: Address | null = null;
  /** Follow: where the camera stays relative to the target. */
  offset: V3 = [0, 3, 8];
  /** Follow: turn the offset with the target's yaw (ry). */
  rotateWithTarget = false;
  /** Added to the target's position for where the camera looks. */
  lookOffset: V3 = [0, 1, 0];
  /** Orbit: the point circled when there is no target. */
  center: V3 = [0, 0, 0];
  /** Orbit angles in degrees, and distance. */
  yaw = 0;
  pitch = 20;
  distance = 10;
  minDistance = 2;
  maxDistance = 50;
  /** Orbit: degrees per second it turns by itself. */
  autoRotate = 0;
  /** Thing id of an element to drag (orbit) and wheel (zoom) on; "" for none. */
  view = "";
  /** Degrees per px dragged. */
  sensitivity = 0.3;
  /** Seconds to close most of the gap to where it should be (0 snaps). */
  damping = 0.2;
  active = true;
  camera: Address = { thing: "camera", component: "camera" };
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.view);
  #position: V3 | null = null;
  #look: V3 | null = null;
  #dt = 0;
  #drag: { x: number; y: number } | null = null;

  start(): void {
    if (!this.view) return;
    const me = { thing: this.thingId, component: this.componentKey };
    for (const event of ["pointerdown", "pointermove", "pointerup", "pointerleave", "wheel"]) this.#ui.listen(event, me, "uiEvent", event === "wheel" ? { prevent: true } : {});
  }

  update(dt: number): void {
    this.#dt = dt;
    if (this.mode === "orbit") this.yaw = (this.yaw + this.autoRotate * dt) % 360;
    if (!this.active) return;
    if (this.target) this.send(this.target, "getPose", { reply: this.replyTo("onPose") });
    else this.#aim(this.center, 0);
  }

  /** Let this rig drive the camera, or stop (it snaps to place when it becomes active). */
  setActive({ active }: { active: boolean }): void {
    if (active && !this.active) {
      this.#position = null;
      this.#look = null;
    }
    this.active = active;
  }

  /** Follow or orbit another Thing's transform (null: the orbit center). */
  setTarget({ target }: { target: Address | null }): void {
    this.target = target;
  }

  /** Turn and zoom the orbit: degrees of yaw and pitch, and a distance change. */
  orbit({ yaw = 0, pitch = 0, zoom = 0 }: { yaw?: number; pitch?: number; zoom?: number }): void {
    this.yaw = (this.yaw + yaw) % 360;
    this.pitch = Math.max(-85, Math.min(85, this.pitch + pitch));
    this.distance = Math.max(this.minDistance, Math.min(this.maxDistance, this.distance + zoom));
  }

  /** Change any of mode, offset, lookOffset, center, yaw, pitch, distance, autoRotate, damping, rotateWithTarget. */
  setProps(props: { mode?: "follow" | "orbit"; offset?: V3; lookOffset?: V3; center?: V3; yaw?: number; pitch?: number; distance?: number; autoRotate?: number; damping?: number; rotateWithTarget?: boolean }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
  }

  /**
   * Answer where the rig puts the camera.
   * @replies position: [number, number, number] - Camera position (null before the first update).
   * @replies target: [number, number, number] - Where it looks.
   * @replies yaw: number - Orbit yaw in degrees.
   * @replies pitch: number - Orbit pitch in degrees.
   * @replies distance: number - Orbit distance.
   * @replies active: boolean - Driving the camera.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { position: this.#position, target: this.#look, yaw: this.yaw, pitch: this.pitch, distance: this.distance, active: this.active });
  }

  /** From the target's transform. */
  onPose(pose: Pose): void {
    if (this.active) this.#aim([pose.x, pose.y, pose.z], pose.ry);
  }

  /** From the ui: drag to orbit, wheel to zoom. */
  uiEvent(e: UiEvent): void {
    if (e.event === "pointerdown") this.#drag = { x: e.x ?? 0, y: e.y ?? 0 };
    else if (e.event === "pointerup" || e.event === "pointerleave") this.#drag = null;
    else if (e.event === "pointermove" && this.#drag) {
      const x = e.x ?? this.#drag.x;
      const y = e.y ?? this.#drag.y;
      this.orbit({ yaw: -(x - this.#drag.x) * this.sensitivity, pitch: (y - this.#drag.y) * this.sensitivity });
      this.#drag = { x, y };
    } else if (e.event === "wheel") this.orbit({ zoom: Math.sign(e.deltaY ?? 1) * Math.max(0.5, this.distance * 0.1) });
  }

  #aim(at: V3, ry: number): void {
    const look: V3 = [at[0] + this.lookOffset[0], at[1] + this.lookOffset[1], at[2] + this.lookOffset[2]];
    let want: V3;
    if (this.mode === "orbit") {
      const yaw = (this.yaw * Math.PI) / 180;
      const pitch = (this.pitch * Math.PI) / 180;
      want = [look[0] + Math.sin(yaw) * Math.cos(pitch) * this.distance, look[1] + Math.sin(pitch) * this.distance, look[2] + Math.cos(yaw) * Math.cos(pitch) * this.distance];
    } else {
      const [ox, oy, oz] = this.offset;
      const turn = this.rotateWithTarget ? ry : 0;
      want = [at[0] + ox * Math.cos(turn) + oz * Math.sin(turn), at[1] + oy, at[2] - ox * Math.sin(turn) + oz * Math.cos(turn)];
    }
    const k = this.damping > 0 ? 1 - Math.exp(-this.#dt / (this.damping / 3)) : 1;
    const ease = (from: V3 | null, to: V3): V3 => (from ? [0, 1, 2].map((i) => (from[i] as number) + ((to[i] as number) - (from[i] as number)) * k) as V3 : [...to]);
    this.#position = ease(this.#position, want);
    this.#look = ease(this.#look, look);
    this.send(this.camera, "setView", { position: this.#position, target: this.#look });
  }
}

export default CameraRig;
