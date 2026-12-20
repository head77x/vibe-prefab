// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import { SceneCollector, type SceneFrame } from "../../interfaces/renderer.js";

/**
 * A renderer that records frames instead of drawing pixels. Implements the renderer interface; for tests and headless runs.
 * @implements renderer
 * @tags rendering, renderer, test
 */
export class RendererMemory extends Component {
  /** Each drawn frame is copied into this array. */
  frames: SceneFrame[] = [];
  /** Only the latest this-many frames are kept (0 keeps all). */
  keep = 0;
  /** Notified with onDrawn({ objects }) after each draw. */
  listeners: Address[] = [];

  readonly #scene = new SceneCollector();

  update(): void {
    const frame = this.#scene.take();
    this.frames.push(structuredClone(frame));
    if (this.keep > 0 && this.frames.length > this.keep) this.frames.splice(0, this.frames.length - this.keep);
    for (const listener of this.listeners) this.send(listener, "onDrawn", { objects: frame.objects.length });
  }

  submit({ object }: { object: unknown }): void {
    this.#scene.submit(object);
  }
  setCamera({ camera }: { camera: unknown }): void {
    this.#scene.setCamera(camera);
  }
  setLight({ id, light }: { id: unknown; light: unknown }): void {
    this.#scene.setLight(id, light);
  }
  removeLight({ id }: { id: unknown }): void {
    this.#scene.removeLight(id);
  }
  setBackground({ color }: { color: unknown }): void {
    this.#scene.setBackground(color);
  }
  /** Set distance fog ({ color, near, far }), or null for none. */
  setFog({ fog }: { fog: unknown }): void {
    this.#scene.setFog(fog);
  }
  /**
   * Find the nearest object of the last draw under a point of the view (x, y from 0 to 1; aspect defaults to 1).
   * @replies hit: boolean - Whether an object is there.
   * @replies id: string - The object's id.
   * @replies point: [number, number, number] - Where the ray meets its box.
   * @replies distance: number - How far from the camera.
   * @replies instance: number - Which instance, for instanced objects.
   */
  pick({ x, y, aspect, reply }: { x: number; y: number; aspect?: number; reply?: Reply }): void {
    this.reply(reply, this.#scene.pick(x, y, aspect));
  }
}

export default RendererMemory;
