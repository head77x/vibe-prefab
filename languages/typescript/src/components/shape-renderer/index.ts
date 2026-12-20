// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../framework/component.js";
import type { SceneMesh, SceneShape } from "../../interfaces/renderer.js";
import { assetUrls } from "../asset-library/index.js";
import type { Pose } from "../transform/index.js";

/** The texture rectangle [u0, v0, u1, v1] of one frame of a sprite sheet (frames left to right, top to bottom). */
export function spriteUv(frame: number, columns: number, rows: number, flipX = false, flipY = false): [number, number, number, number] {
  const c = Math.max(1, Math.floor(columns));
  const r = Math.max(1, Math.floor(rows));
  const f = ((Math.floor(frame) % (c * r)) + c * r) % (c * r);
  const col = f % c;
  const row = Math.floor(f / c);
  let [u0, u1] = [col / c, (col + 1) / c];
  let [v0, v1] = [1 - (row + 1) / r, 1 - row / r];
  if (flipX) [u0, u1] = [u1, u0];
  if (flipY) [v0, v1] = [v1, v0];
  return [u0, v0, u1, v1];
}

/**
 * Draws one shape at the Thing's Transform every update, through a renderer component (which one —
 * three.js or another engine — is up to the program). Several can sit on one Thing with offsets. It is
 * Unity's MeshRenderer for primitives, and with a texture on a plane its SpriteRenderer: sprite sheets
 * (columns × rows, frame), flipX / flipY, sortingOrder; with billboard, its BillboardRenderer; with shape
 * "mesh" and a mesh, its MeshFilter + MeshRenderer for custom triangles.
 * @tags rendering, 3d
 */
export class ShapeRenderer extends Component {
  shape: SceneShape = "box";
  size: [number, number, number] = [1, 1, 1];
  color = "#ffffff";
  emissive = "#000000";
  opacity = 1;
  /** Multiplies size. */
  scale = 1;
  /** Position offset from the Transform. */
  offset: [number, number, number] = [0, 0, 0];
  /** Rotation added to the Transform's rotation (radians). */
  rotation: [number, number, number] = [0, 0, 0];
  /** An image on the shape, tinted by color (SpriteRenderer.sprite): a URL, a data: URL, or an "asset:<id>" reference resolved through assets. */
  texture = "";
  /** Sprite sheet layout and the frame shown (animate frame for flip-book animation). */
  columns = 1;
  rows = 1;
  frame = 0;
  flipX = false;
  flipY = false;
  /** Faces the camera (BillboardRenderer). */
  billboard = false;
  /** Not lit by lights (sprites usually are not). */
  unlit = false;
  /** Drawn in front of lower orders at the same depth (2D sorting): a tiny z offset per step. */
  sortingOrder = 0;
  /** shape "mesh": the triangles (MeshFilter.mesh), in units scaled by size. */
  mesh: SceneMesh | null = null;
  /** Drawn at all (Renderer.enabled). */
  visible = true;
  renderer: Address = { thing: "screen", component: "renderer" };
  transform: Address = { component: "transform" };
  /** The asset library that resolves "asset:<id>" textures. */
  assets: Address | null = { thing: "assets", component: "assets" };

  readonly #assets = assetUrls((to, action, payload) => this.send(to, action, payload), () => this.assets, (action) => this.replyTo(action));

  update(): void {
    if (this.visible) this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  /** Show or hide (Renderer.enabled). */
  setVisible({ visible }: { visible: boolean }): void {
    this.visible = visible;
  }

  /** Change the sprite: any of texture, frame, columns, rows, flipX, flipY, shape, size. */
  setSprite(props: { texture?: string; frame?: number; columns?: number; rows?: number; flipX?: boolean; flipY?: boolean; shape?: SceneShape; size?: [number, number, number] }): void {
    for (const [k, v] of Object.entries(props)) if (v !== undefined) Object.assign(this, { [k]: v });
  }

  /** Replace the custom mesh (give it a new version when its triangles change). */
  setMesh({ mesh }: { mesh: SceneMesh | null }): void {
    this.mesh = mesh;
  }

  setLook({ color = this.color, emissive = this.emissive, opacity = this.opacity, scale = this.scale }: { color?: string; emissive?: string; opacity?: number; scale?: number }): void {
    this.color = color;
    this.emissive = emissive;
    this.opacity = Math.max(0, Math.min(1, opacity));
    this.scale = scale;
  }

  /** From the asset library: the URL behind an "asset:<id>" texture (used from the next frame; nothing is drawn until then). */
  onAsset(answer: { urls?: Record<string, string> }): void {
    this.#assets.answer(answer);
  }

  onPose(pose: Pose): void {
    const texture = this.#assets.url(this.texture);
    // An "asset:<id>" texture whose URL is not known (yet, or at all) is not drawn as a bare shape.
    if (this.texture && !texture) return;
    const [ox, oy, oz] = this.offset;
    const [rx, ry, rz] = this.rotation;
    const [sx, sy, sz] = this.size;
    this.send(this.renderer, "submit", {
      object: {
        id: `${this.thingId}/${this.componentKey}`,
        shape: this.shape,
        size: [sx * this.scale, sy * this.scale, sz * this.scale],
        color: this.color,
        emissive: this.emissive,
        opacity: this.opacity,
        position: [pose.x + ox, pose.y + oy, pose.z + oz + this.sortingOrder * 0.001],
        rotation: [pose.rx + rx, pose.ry + ry, pose.rz + rz],
        ...(texture ? { texture, uv: spriteUv(this.frame, this.columns, this.rows, this.flipX, this.flipY) } : {}),
        ...(this.billboard ? { billboard: true } : {}),
        ...(this.unlit ? { unlit: true } : {}),
        ...(this.shape === "mesh" && this.mesh ? { mesh: this.mesh } : {}),
      },
    });
  }
}

export default ShapeRenderer;
