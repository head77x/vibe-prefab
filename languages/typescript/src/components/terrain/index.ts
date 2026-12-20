// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { SceneInstance, SceneMesh, Vec3 } from "../../interfaces/renderer.js";
import type { Pose } from "../transform/index.js";

/** Smooth value noise from 0 to 1 at (x, z), repeatable for a seed. */
export function valueNoise(x: number, z: number, seed: number): number {
  const hash = (i: number, j: number) => {
    let h = (i * 374761393 + j * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [fx, fz] = [x - i, z - j];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v] = [s(fx), s(fz)];
  const a = hash(i, j) * (1 - u) + hash(i + 1, j) * u;
  const b = hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u;
  return a * (1 - v) + b * v;
}

/**
 * A heightmap (rows along z, columns along x, values 0–1): fractal value noise (octaves halve in size and
 * strength), optionally fading to 0 at the borders so the terrain meets flat ground around it.
 */
export function generateHeights(resolution: number, { seed = 1, scale = 4, octaves = 4, edgeFalloff = 0 }: { seed?: number; scale?: number; octaves?: number; edgeFalloff?: number } = {}): number[][] {
  const n = Math.max(2, Math.floor(resolution));
  const rows: number[][] = [];
  for (let r = 0; r < n; r++) {
    const row: number[] = [];
    for (let c = 0; c < n; c++) {
      let h = 0;
      let amp = 1;
      let freq = scale / (n - 1);
      let total = 0;
      for (let o = 0; o < octaves; o++) {
        h += valueNoise(c * freq, r * freq, seed + o * 17) * amp;
        total += amp;
        amp /= 2;
        freq *= 2;
      }
      h /= total;
      if (edgeFalloff > 0) {
        const edge = Math.min(c, r, n - 1 - c, n - 1 - r) / ((n - 1) * edgeFalloff);
        h *= Math.min(1, edge) ** 2 * (3 - 2 * Math.min(1, edge));
      }
      row.push(h);
    }
    rows.push(row);
  }
  return rows;
}

const hex = (color: string): [number, number, number] => [parseInt(color.slice(1, 3), 16) / 255, parseInt(color.slice(3, 5), 16) / 255, parseInt(color.slice(5, 7), 16) / 255];

/**
 * A landscape (Unity's Terrain with its TerrainData, TerrainLayers, trees, details, and TerrainCollider
 * link): a heightmap drawn as a colored mesh, trees and wind-swayed grass placed on it, and a heightfield
 * for the collider on the same Thing. It is centered on the Thing in x and z, with its base at the Thing's y.
 * Heights come from `heights`, or are generated from noise. raise digs or piles up earth like the
 * terrain brushes; getHeight answers the ground height (SampleHeight).
 *
 * @tags rendering, physics, unity
 */
export class Terrain extends Component {
  /** Width (x), highest height (y), and depth (z). */
  size: Vec3 = [40, 6, 40];
  /** Samples per side of the heightmap. */
  resolution = 33;
  /** Heights from 0 to 1, rows along z; empty generates them from noise. */
  heights: number[][] = [];
  /** Noise for generated heights: seed, hills across the terrain (scale), detail (octaves), and how much of the border slopes down to 0. */
  noise: { seed: number; scale: number; octaves: number; edgeFalloff: number } = { seed: 1, scale: 3, octaves: 4, edgeFalloff: 0.15 };
  /** Colors by height (TerrainLayers), lowest first: each applies from its height (0–1) up, blended near the change. */
  layers: { height: number; color: string }[] = [
    { height: 0, color: "#c2b280" },
    { height: 0.08, color: "#5a8f3d" },
    { height: 0.55, color: "#7a6a55" },
    { height: 0.85, color: "#f4f6f7" },
  ];
  /** Trees placed where the land is between minHeight and maxHeight (0–1) and not too steep. */
  trees: { count: number; minHeight: number; maxHeight: number; seed: number; color: string; size: number } = { count: 40, minHeight: 0.1, maxHeight: 0.6, seed: 7, color: "#2e7d32", size: 1.6 };
  /** Grass blades (details), swaying in the wind. */
  grass: { count: number; minHeight: number; maxHeight: number; seed: number; color: string } = { count: 300, minHeight: 0.06, maxHeight: 0.5, seed: 11, color: "#7dcea0" };
  /** Wind zones the grass and trees listen to. */
  windZones: Address[] = [];
  /** The collider to give the heightfield (null: no TerrainCollider). */
  collider: Address | null = { component: "collider" };
  renderer: Address = { thing: "screen", component: "renderer" };
  transform: Address = { component: "transform" };

  #pose: Pose | null = null;
  #version = 0;
  #mesh: SceneMesh | null = null;
  #trees: SceneInstance[] = [];
  #grass: { position: Vec3; phase: number; scale: number }[] = [];
  #wind: Vec3 = [0, 0, 0];
  #winds = new Map<string, Vec3>();
  #time = 0;

  start(): void {
    if (this.heights.length < 2) this.heights = generateHeights(this.resolution, this.noise);
    this.#rebuild();
  }

  update(dt: number): void {
    this.#time += dt;
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
    for (const [i, zone] of this.windZones.entries()) this.send(zone, "getWind", { position: this.#center(), reply: this.replyTo("onWind", i) });
  }

  /** From the transform: draw where the Thing is. */
  onPose(pose: Pose): void {
    this.#pose = pose;
    const base: Vec3 = [pose.x, pose.y, pose.z];
    const id = `${this.thingId}/${this.componentKey}`;
    this.send(this.renderer, "submit", { object: { id, shape: "mesh", mesh: this.#mesh, size: this.size, color: "#ffffff", position: base } });
    if (this.#trees.length > 0) {
      const sway = this.#wind[0] * 0.02;
      const trunks = this.#trees.map((t) => ({ ...t, position: [t.position[0], t.position[1] + (t.scale ?? 1) * 0.4, t.position[2]] as Vec3 }));
      const crowns = this.#trees.map((t) => ({ ...t, position: [t.position[0], t.position[1] + (t.scale ?? 1) * 1.4, t.position[2]] as Vec3, rotation: [this.#wind[2] * 0.02, 0, -sway] as Vec3 }));
      this.send(this.renderer, "submit", { object: { id: `${id}/trunks`, shape: "cylinder", size: [0.25, 0.8, 0.25], color: "#6d4c41", position: base, instances: trunks } });
      this.send(this.renderer, "submit", { object: { id: `${id}/trees`, shape: "cone", size: [1, 1.4, 1], color: this.trees.color, position: base, instances: crowns } });
    }
    if (this.#grass.length > 0) {
      const strength = Math.hypot(this.#wind[0], this.#wind[2]);
      const lean = (phase: number) => 0.15 + strength * 0.06 * (1 + Math.sin(this.#time * 3 + phase));
      const dir = strength > 1e-6 ? [this.#wind[0] / strength, this.#wind[2] / strength] : [1, 0];
      const blades = this.#grass.map((g) => ({ position: g.position, scale: g.scale, rotation: [(dir[1] as number) * lean(g.phase), 0, -(dir[0] as number) * lean(g.phase)] as Vec3 }));
      this.send(this.renderer, "submit", { object: { id: `${id}/grass`, shape: "box", size: [0.06, 0.5, 0.06], color: this.grass.color, position: base, instances: blades } });
    }
  }

  /** From a wind zone: its push here. */
  onWind({ force, context }: { force?: Vec3; context?: number }): void {
    if (!force) return;
    this.#winds.set(String(context ?? 0), force);
    this.#wind = [...this.#winds.values()].reduce<Vec3>((s, f) => [s[0] + f[0], s[1] + f[1], s[2] + f[2]], [0, 0, 0]);
  }

  /**
   * The ground height and surface normal at a world point (Terrain.SampleHeight).
   * @replies y: number - Ground height.
   * @replies normal: Vec3 - Surface normal.
   * @replies inside: boolean - The point is over the terrain.
   */
  getHeight({ x, z, reply }: { x: number; z: number; reply?: Reply }): void {
    const p = this.#pose ?? { x: 0, y: 0, z: 0 };
    const local = this.#sample(x - p.x, z - p.z);
    this.reply(reply, local ? { y: p.y + local.y, normal: local.normal, inside: true } : { y: p.y, normal: [0, 1, 0], inside: false });
  }

  /** Replace the heightmap (TerrainData.SetHeights). */
  setHeights({ heights }: { heights: number[][] }): void {
    this.heights = heights.map((r) => [...r]);
    this.#rebuild();
  }

  /** Raise (or with a negative amount, lower) the land around a world point, fading out to radius (a terrain brush). */
  raise({ x, z, radius, amount }: { x: number; z: number; radius: number; amount: number }): void {
    const p = this.#pose ?? { x: 0, y: 0, z: 0 };
    const n = this.heights.length;
    const m = this.heights[0]?.length ?? 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < m; c++) {
        const wx = p.x + (c / (m - 1) - 0.5) * this.size[0];
        const wz = p.z + (r / (n - 1) - 0.5) * this.size[2];
        const d = Math.hypot(wx - x, wz - z) / radius;
        if (d >= 1) continue;
        const row = this.heights[r] as number[];
        row[c] = Math.max(0, Math.min(1, (row[c] as number) + (amount / this.size[1]) * (1 - d * d) ** 2));
      }
    }
    this.#rebuild();
  }

  #center(): Vec3 {
    const p = this.#pose ?? { x: 0, y: 0, z: 0 };
    return [p.x, p.y, p.z];
  }

  /** Height (above the base) and normal at a point relative to the center, bilinear between samples. */
  #sample(x: number, z: number): { y: number; normal: Vec3 } | null {
    const rows = this.heights.length;
    const cols = this.heights[0]?.length ?? 0;
    const u = (x / this.size[0] + 0.5) * (cols - 1);
    const v = (z / this.size[2] + 0.5) * (rows - 1);
    if (rows < 2 || cols < 2 || u < 0 || v < 0 || u > cols - 1 || v > rows - 1) return null;
    const h = (c: number, r: number) => (this.heights[Math.min(r, rows - 1)]?.[Math.min(c, cols - 1)] ?? 0) * this.size[1];
    const [i, j] = [Math.min(Math.floor(u), cols - 2), Math.min(Math.floor(v), rows - 2)];
    const [fu, fv] = [u - i, v - j];
    const y = (h(i, j) * (1 - fu) + h(i + 1, j) * fu) * (1 - fv) + (h(i, j + 1) * (1 - fu) + h(i + 1, j + 1) * fu) * fv;
    const dx = ((h(i + 1, j) - h(i, j)) * (1 - fv) + (h(i + 1, j + 1) - h(i, j + 1)) * fv) / (this.size[0] / (cols - 1));
    const dz = ((h(i, j + 1) - h(i, j)) * (1 - fu) + (h(i + 1, j + 1) - h(i + 1, j)) * fu) / (this.size[2] / (rows - 1));
    const l = Math.hypot(dx, 1, dz);
    return { y, normal: [-dx / l, 1 / l, -dz / l] };
  }

  #colorAt(h: number): [number, number, number] {
    const layers = [...this.layers].sort((a, b) => a.height - b.height);
    let color = hex(layers[0]?.color ?? "#808080");
    for (const layer of layers) {
      const k = Math.max(0, Math.min(1, (h - layer.height) / 0.04 + 0.5));
      if (k <= 0) break;
      const c = hex(layer.color);
      color = [color[0] + (c[0] - color[0]) * k, color[1] + (c[1] - color[1]) * k, color[2] + (c[2] - color[2]) * k];
    }
    return color;
  }

  /** Mesh, trees, grass, and the collider's heightfield, from the heightmap. */
  #rebuild(): void {
    const rows = this.heights.length;
    const cols = this.heights[0]?.length ?? 0;
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const h = this.heights[r]?.[c] ?? 0;
        positions.push(c / (cols - 1) - 0.5, h, r / (rows - 1) - 0.5);
        colors.push(...this.#colorAt(h));
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const i = r * cols + c;
        indices.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1);
      }
    }
    this.#version += 1;
    this.#mesh = { positions, indices, colors, version: `${this.thingId}:${this.#version}` };
    this.#trees = this.#scatter(this.trees, 0.8).map(({ position, scale }) => ({ position, scale }));
    this.#grass = this.#scatter(this.grass, 0.9).map(({ position, scale }, i) => ({ position: [position[0], position[1] + 0.25 * scale, position[2]], scale, phase: i * 1.7 }));
    if (this.collider) this.send(this.collider, "setProps", { shape: "heightfield", size: this.size, heights: this.heights.map((r) => [...r]) });
  }

  /** Repeatable spots (relative to the center) whose height and steepness suit a kind of plant. */
  #scatter(kind: { count: number; minHeight: number; maxHeight: number; seed: number; size?: number }, minUp: number): { position: Vec3; scale: number }[] {
    const out: { position: Vec3; scale: number }[] = [];
    let seed = kind.seed;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let tries = 0; out.length < kind.count && tries < kind.count * 20; tries++) {
      const x = (random() - 0.5) * this.size[0] * 0.96;
      const z = (random() - 0.5) * this.size[2] * 0.96;
      const s = this.#sample(x, z);
      const scale = (kind.size ?? 1) * (0.7 + random() * 0.6);
      if (!s) continue;
      const h = s.y / this.size[1];
      if (h < kind.minHeight || h > kind.maxHeight || s.normal[1] < minUp) continue;
      out.push({ position: [x, s.y, z], scale });
    }
    return out;
  }
}

export default Terrain;
