// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { Contact, Vec3 } from "../../interfaces/physics.js";
import type { SceneInstance } from "../../interfaces/renderer.js";
import { contactMessages } from "../collider/index.js";
import type { Pose } from "../transform/index.js";

export type Tile = { color: string; texture?: string; solid?: boolean; height?: number; layer?: string };

/**
 * A grid of tiles (Unity's Grid + Tilemap + TilemapRenderer + TilemapCollider2D with a CompositeCollider):
 * rows of characters, each looked up in the palette. Each kind of tile is drawn as one instanced batch;
 * solid tiles become colliders, with runs of neighbours merged into one box. In the "xy" plane (2D) row 0
 * is the top row and rows go down from the Thing; in "xz" (3D floors and walls) rows go along +z. Tiles
 * can be read and changed (GetTile / SetTile / BoxFill), and cells found from world points (WorldToCell).
 *
 * @tags rendering, physics, unity
 */
export class Tilemap extends Component {
  plane: "xy" | "xz" = "xy";
  cellSize = 1;
  /** The tiles, one character per cell; characters not in the palette are empty. */
  rows: string[] = [];
  palette: Record<string, Tile> = {};
  /** Make colliders for solid tiles. */
  collide = true;
  world: Address = { thing: "physics", component: "world" };
  renderer: Address = { thing: "screen", component: "renderer" };
  transform: Address = { component: "transform" };

  #pose: Pose | null = null;
  #colliders: string[] = [];
  #registered = "";

  update(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  destroy(): void {
    for (const id of this.#colliders) this.send(this.world, "removeCollider", { id });
  }

  /** From the transform: draw the tiles, and (re)make colliders when the map or its place changed. */
  onPose(pose: Pose): void {
    this.#pose = pose;
    const key = `${pose.x},${pose.y},${pose.z}|${this.rows.join("\n")}`;
    if (this.collide && key !== this.#registered) {
      this.#registered = key;
      this.#makeColliders();
    }
    const batches = new Map<string, SceneInstance[]>();
    this.rows.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        if (!this.palette[ch]) return;
        const list = batches.get(ch) ?? [];
        list.push({ position: this.#local(c, r, this.palette[ch]) });
        batches.set(ch, list);
      });
    });
    for (const [ch, instances] of batches) {
      const tile = this.palette[ch] as Tile;
      const h = tile.height ?? (this.plane === "xz" ? 0.1 : 0.2) * this.cellSize;
      this.send(this.renderer, "submit", {
        object: {
          id: `${this.thingId}/${this.componentKey}/${ch.charCodeAt(0)}`,
          shape: "box",
          size: this.plane === "xz" ? [this.cellSize, h, this.cellSize] : [this.cellSize, this.cellSize, h],
          color: tile.color,
          position: [pose.x, pose.y, pose.z],
          instances: instances.map((i) => ({ ...i, color: tile.color })),
          ...(tile.texture ? { texture: tile.texture } : {}),
        },
      });
    }
  }

  /** From the world: something touched a tile collider (broadcast like a collider does). */
  onContact(c: Contact): void {
    for (const m of contactMessages(c)) this.broadcast(m.action, m.payload);
  }

  /** Put a tile in a cell (SetTile); " " clears it. Rows and columns grow as needed. */
  setTile({ col, row, tile }: { col: number; row: number; tile: string }): void {
    this.fill({ col, row, cols: 1, rows: 1, tile });
  }

  /** Fill a rectangle of cells with one tile (BoxFill). */
  fill({ col, row, cols, rows, tile }: { col: number; row: number; cols: number; rows: number; tile: string }): void {
    const ch = (tile || " ").charAt(0);
    const out = [...this.rows];
    for (let r = row; r < row + rows; r++) {
      if (r < 0) continue;
      while (out.length <= r) out.push("");
      const cells = [...(out[r] as string)];
      for (let c = col; c < col + cols; c++) {
        if (c < 0) continue;
        while (cells.length <= c) cells.push(" ");
        cells[c] = ch;
      }
      out[r] = cells.join("");
    }
    this.rows = out;
  }

  /**
   * The tile in a cell (GetTile).
   * @replies tile: string - Its character ("" when empty).
   * @replies solid: boolean - It has a collider.
   */
  getTile({ col, row, reply }: { col: number; row: number; reply?: Reply }): void {
    const ch = this.rows[row]?.[col] ?? "";
    const tile = this.palette[ch];
    this.reply(reply, { tile: tile ? ch : "", solid: !!tile?.solid });
  }

  /**
   * The cell under a world point (WorldToCell), and its tile.
   * @replies col: number - Column.
   * @replies row: number - Row.
   * @replies tile: string - Its character ("" when empty).
   */
  cellAt({ position, reply }: { position: Vec3; reply?: Reply }): void {
    const p = this.#pose ?? { x: 0, y: 0, z: 0 };
    const col = Math.floor((position[0] - p.x) / this.cellSize);
    const row = this.plane === "xy" ? Math.floor((p.y - position[1]) / this.cellSize) : Math.floor((position[2] - p.z) / this.cellSize);
    const ch = this.rows[row]?.[col] ?? "";
    this.reply(reply, { col, row, tile: this.palette[ch] ? ch : "" });
  }

  /**
   * The world center of a cell (GetCellCenterWorld).
   * @replies position: Vec3 - The center.
   */
  cellCenter({ col, row, reply }: { col: number; row: number; reply?: Reply }): void {
    const p = this.#pose ?? { x: 0, y: 0, z: 0 };
    const l = this.#local(col, row, { color: "", height: 0 });
    this.reply(reply, { position: [p.x + l[0], p.y + l[1], p.z + l[2]] });
  }

  /** A cell's center relative to the Thing (raised by half the tile's height in xz). */
  #local(c: number, r: number, tile: Tile): Vec3 {
    const s = this.cellSize;
    if (this.plane === "xz") return [(c + 0.5) * s, (tile.height ?? 0.1 * s) / 2, (r + 0.5) * s];
    return [(c + 0.5) * s, -(r + 0.5) * s, 0];
  }

  /** One box collider per run of the same solid tile along a row. */
  #makeColliders(): void {
    for (const id of this.#colliders) this.send(this.world, "removeCollider", { id });
    this.#colliders = [];
    const p = this.#pose as Pose;
    const s = this.cellSize;
    this.rows.forEach((row, r) => {
      let c = 0;
      while (c < row.length) {
        const ch = row[c] as string;
        const tile = this.palette[ch];
        if (!tile?.solid) {
          c += 1;
          continue;
        }
        let end = c;
        while (row[end + 1] === ch) end += 1;
        const n = end - c + 1;
        const h = tile.height ?? (this.plane === "xz" ? 0.1 : 0.2) * s;
        const id = `${this.thingId}/${this.componentKey}/${r}:${c}`;
        const position: Vec3 = this.plane === "xz" ? [p.x + (c + n / 2) * s, p.y + h / 2, p.z + (r + 0.5) * s] : [p.x + (c + n / 2) * s, p.y - (r + 0.5) * s, p.z];
        const size: Vec3 = this.plane === "xz" ? [n * s, h, s] : [n * s, s, 1];
        const collider = { id, body: "", thing: this.thingId, shape: "box", radius: 0.5, size, height: 1, points: [], heights: [], offset: [0, 0, 0], isTrigger: false, layer: tile.layer ?? "default", friction: 0.4, bounciness: 0, position, rotation: 0 };
        this.send(this.world, "setCollider", { collider, to: { thing: this.thingId, component: this.componentKey } });
        this.#colliders.push(id);
        c = end + 1;
      }
    });
  }
}

export default Tilemap;
