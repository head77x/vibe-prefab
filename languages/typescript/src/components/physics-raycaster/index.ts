// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { cameraRay, type SceneCamera, type Vec3 } from "../../interfaces/renderer.js";
import { fire, type Handler, type UiEvent, uiClient } from "../../interfaces/ui.js";

type Pending = { event: string; u: number; v: number; aspect: number; button?: number };

/**
 * Turns pointer events on a 3D view into events on the Things under the pointer (Unity's PhysicsRaycaster,
 * Physics2DRaycaster, and clicking on renderers). It casts the camera ray through the pointer: into the physics
 * world ("physics"), at the z = 0 plane of a 2D world ("physics2d"), or against what the renderer drew
 * ("renderer"), and sends the hit Thing onPointerDown, onPointerUp, onPointerClick, onPointerEnter, and
 * onPointerExit ({ point, button? }) to all its components. view is the Thing whose element shows the scene
 * (a viewport-3d control, or the element renderer-three draws in).
 *
 * @tags input, events, physics, unity
 */
export class PhysicsRaycaster extends Component {
  /** Thing id of the element the scene is drawn in. */
  view = "view";
  mode: "physics" | "physics2d" | "renderer" = "physics";
  /** Only colliders on these layers ([] for all). */
  layers: string[] = [];
  maxDistance = 1000;
  /** Track the pointer for enter and exit (a ray on every move). */
  hover = true;
  /** Sent for every pointer event with what is under it: { sender, event, thing ("" for nothing), point }. */
  onPointer: Handler | null = null;
  camera: Address = { thing: "camera", component: "camera" };
  world: Address = { thing: "physics", component: "world" };
  renderer: Address = { thing: "screen", component: "renderer" };
  ui: Address = { thing: "ui", component: "ui" };

  readonly #ui = uiClient((to, action, payload) => this.send(to, action, payload), () => this.ui, () => this.view);
  #hovered = "";
  #pressed = "";

  start(): void {
    const me = { thing: this.thingId, component: this.componentKey };
    const events = ["pointerdown", "pointerup", "click", ...(this.hover ? ["pointermove", "pointerleave"] : [])];
    for (const event of events) this.#ui.listen(event, me, "uiEvent");
  }

  /**
   * Answer what the pointer is over and what it pressed.
   * @replies hovered: string - Thing under the pointer ("" for none).
   * @replies pressed: string - Thing the pointer went down on ("" for none).
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { hovered: this.#hovered, pressed: this.#pressed });
  }

  /** From the ui: a pointer event on the view. */
  uiEvent(e: UiEvent): void {
    if (e.event === "pointerleave") return this.#hit({ event: "pointerleave", u: 0, v: 0, aspect: 1 }, "", [0, 0, 0]);
    this.#ui.get(this.replyTo("onViewBounds", { event: e.event, x: e.x ?? 0, y: e.y ?? 0, button: e.button }));
  }

  /** From the ui: the view's size, to turn the pointer into 0–1 view coordinates. */
  onViewBounds({ bounds, context }: { bounds?: { width: number; height: number }; context: { event: string; x: number; y: number; button?: number } }): void {
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
    const p: Pending = { event: context.event, u: context.x / bounds.width, v: context.y / bounds.height, aspect: bounds.width / bounds.height, ...(context.button !== undefined ? { button: context.button } : {}) };
    if (this.mode === "renderer") this.send(this.renderer, "pick", { x: p.u, y: p.v, aspect: p.aspect, reply: this.replyTo("onHit", p) });
    else this.send(this.camera, "getView", { reply: this.replyTo("onView", p) });
  }

  /** From the camera: cast the ray. */
  onView(view: { kind: "perspective" | "orthographic"; fov: number; height: number; position: Vec3; target: Vec3; context: Pending }): void {
    const p = view.context;
    const camera: SceneCamera = view.kind === "orthographic" ? { kind: "orthographic", height: view.height, position: view.position, target: view.target } : { kind: "perspective", fov: view.fov, position: view.position, target: view.target };
    const ray = cameraRay(camera, p.aspect, p.u, p.v);
    const layers = this.layers.length > 0 ? { layers: this.layers } : {};
    if (this.mode === "physics") {
      this.send(this.world, "raycast", { origin: ray.origin, direction: ray.direction, maxDistance: this.maxDistance, ...layers, reply: this.replyTo("onHit", p) });
      return;
    }
    const t = Math.abs(ray.direction[2]) < 1e-9 ? -1 : -ray.origin[2] / ray.direction[2];
    if (t < 0) return this.#hit(p, "", [0, 0, 0]);
    const point: Vec3 = [ray.origin[0] + ray.direction[0] * t, ray.origin[1] + ray.direction[1] * t, 0];
    this.send(this.world, "overlap", { center: point, radius: 0.001, ...layers, reply: this.replyTo("onHit", { ...p, point }) });
  }

  /** From the world or the renderer: what the ray hit. */
  onHit(r: { hit?: boolean; thing?: string; id?: string; things?: string[]; point?: Vec3; context: Pending & { point?: Vec3 } }): void {
    const thing = r.things ? (r.things[0] ?? "") : r.hit ? (r.thing ?? r.id?.split("/")[0] ?? "") : "";
    this.#hit(r.context, thing, r.point ?? r.context.point ?? [0, 0, 0]);
  }

  #hit(p: Pending, thing: string, point: Vec3): void {
    const data = { point, ...(p.button !== undefined ? { button: p.button } : {}) };
    const tell = (to: string, action: string) => {
      if (to) this.send({ thing: to, component: "*" }, action, data);
    };
    if (p.event === "pointermove" || p.event === "pointerleave") {
      if (thing !== this.#hovered) {
        tell(this.#hovered, "onPointerExit");
        this.#hovered = thing;
        tell(thing, "onPointerEnter");
      }
    } else if (p.event === "pointerdown") {
      this.#pressed = thing;
      tell(thing, "onPointerDown");
    } else if (p.event === "pointerup") {
      tell(this.#pressed || thing, "onPointerUp");
    } else if (p.event === "click") {
      if (thing && thing === this.#pressed) tell(thing, "onPointerClick");
      this.#pressed = "";
    }
    fire((to, a, pl) => this.send(to, a, pl), this.onPointer, "onPointer", { sender: this.thingId, event: p.event, thing, point });
  }
}

export default PhysicsRaycaster;
