// SPDX-License-Identifier: Apache-2.0
import type { Address } from "../framework/component.js";
import type { InterfaceDefinition } from "../schema.js";

/**
 * renderer: draws an engine-independent description of a 3D scene.
 *
 * Other components never know which engine draws. During a tick they send `submit` for every
 * object that should be visible; in its next `update` the renderer draws everything submitted
 * since the previous draw, then starts collecting again. Camera, lights, and background persist
 * until they are changed. After each draw, renderers notify their `listeners` with `onDrawn({ objects })`.
 *
 * Swapping the rendering engine = writing one new component that implements this interface and
 * passes runRendererConformance(). No game or app code changes.
 *
 * Conventions: right-handed, +y up, Euler XYZ radians, "#rrggbb" colors. Unit shapes are 1 world
 * unit across before `size` scales them: box 1x1x1, sphere diameter 1, cone and cylinder diameter 1
 * and height 1 along +y (the cone points to +y); plane 1x1 and disk diameter 1 facing +z; capsule diameter
 * size[0] and total height size[1] along +y, with round ends however it is stretched; torus outer diameter 1
 * around the z axis (tube diameter 0.25); line: a tube of `width` through `points` (world space); mesh: the
 * object's own triangles (`mesh`), in local units scaled by size (terrain, procedural shapes).
 *
 * Optional per object: a texture (with a uv sub-rectangle), billboard (faces the camera), unlit, and
 * instances (many copies in one object, for particles and crowds).
 */

export type Vec3 = [number, number, number];
export type SceneShape = "box" | "sphere" | "cone" | "cylinder" | "plane" | "disk" | "capsule" | "torus" | "line" | "mesh";

/**
 * A custom triangle mesh (MeshFilter): vertex positions [x, y, z, x, y, z, …], triangles as vertex index
 * triples (counter-clockwise seen from the front), and optional vertex colors [r, g, b, …] from 0 to 1.
 * Renderers rebuild their geometry only when `version` changes, so keep it while the mesh stays the same.
 */
export type SceneMesh = { positions: number[]; indices: number[]; colors?: number[]; version: string };

/** One copy of an instanced object: its position (relative to the object), scale (times size), color, rotation. */
export type SceneInstance = { position: Vec3; scale?: number; color?: string; rotation?: Vec3 };

export type SceneObject = {
  /** Stable id. The same id in the next frame is the same object. */
  id: string;
  shape: SceneShape;
  size: Vec3;
  color: string;
  emissive?: string;
  position: Vec3;
  rotation?: Vec3;
  /** 0 (invisible) to 1 (solid). */
  opacity?: number;
  /** An image (URL or data: URL) on the surface, tinted by color (sprites, billboards, tiles). */
  texture?: string;
  /** The part of the texture shown: [u0, v0, u1, v1] from 0 to 1 (sprite sheets, atlases). */
  uv?: [number, number, number, number];
  /** Always faces the camera; rotation[2] still turns it in the view (billboards, particles). */
  billboard?: boolean;
  /** Not lit: drawn in its own color (sprites, particles, UI in the world). */
  unlit?: boolean;
  /** shape "line": the points it goes through, in world space, and its thickness. */
  points?: Vec3[];
  width?: number;
  /** Draw many copies at once (particles, crowds): each instance is placed relative to position. */
  instances?: SceneInstance[];
  /** shape "mesh": its triangles. */
  mesh?: SceneMesh;
};

export type SceneCamera =
  | { kind: "perspective"; fov: number; position: Vec3; target: Vec3 }
  | { kind: "orthographic"; height: number; position: Vec3; target: Vec3 };

export type SceneLight =
  | { kind: "ambient"; color: string; intensity: number }
  | { kind: "directional"; color: string; intensity: number; position: Vec3 };

/** Distance fog: things fade into color from near to far (world units from the camera). */
export type SceneFog = { color: string; near: number; far: number };

/** What one draw contains. */
export type SceneFrame = { background: string; fog: SceneFog | null; camera: SceneCamera; lights: SceneLight[]; objects: SceneObject[] };

export type RendererListeners = Address[];

export const SCENE_SHAPES: readonly SceneShape[] = ["box", "sphere", "cone", "cylinder", "plane", "disk", "capsule", "torus", "line", "mesh"];
const COLOR = /^#[0-9a-fA-F]{6}$/;

function fail(path: string, message: string): never {
  throw new TypeError(`Invalid scene ${path}: ${message}`);
}
function color(value: unknown, path: string): void {
  if (typeof value !== "string" || !COLOR.test(value)) fail(path, 'must be a "#rrggbb" color.');
}
function vec3(value: unknown, path: string): void {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((n) => typeof n === "number" && Number.isFinite(n))) fail(path, "must be three finite numbers.");
}
function number(value: unknown, path: string, min: number, max: number): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) fail(path, `must be a number from ${min} to ${max}.`);
}

export function validateSceneObject(object: unknown): asserts object is SceneObject {
  const o = object as Partial<SceneObject> | null;
  if (typeof o !== "object" || o === null) fail("object", "must be an object.");
  if (typeof o.id !== "string" || o.id.length === 0) fail("object.id", "must be a non-empty string.");
  if (!SCENE_SHAPES.includes(o.shape as SceneShape)) fail(`object "${o.id}" shape`, `must be one of ${SCENE_SHAPES.join(", ")}.`);
  vec3(o.size, `object "${o.id}" size`);
  color(o.color, `object "${o.id}" color`);
  if (o.emissive !== undefined) color(o.emissive, `object "${o.id}" emissive`);
  vec3(o.position, `object "${o.id}" position`);
  if (o.rotation !== undefined) vec3(o.rotation, `object "${o.id}" rotation`);
  if (o.opacity !== undefined) number(o.opacity, `object "${o.id}" opacity`, 0, 1);
  if (o.texture !== undefined && (typeof o.texture !== "string" || o.texture.length === 0)) fail(`object "${o.id}" texture`, "must be a non-empty URL.");
  if (o.uv !== undefined && (!Array.isArray(o.uv) || o.uv.length !== 4 || !o.uv.every((n) => typeof n === "number" && Number.isFinite(n)))) fail(`object "${o.id}" uv`, "must be four numbers [u0, v0, u1, v1].");
  if (o.shape === "line") {
    if (!Array.isArray(o.points)) fail(`object "${o.id}" points`, "a line needs points.");
    o.points.forEach((p, i) => vec3(p, `object "${o.id}" points[${i}]`));
    if (o.width !== undefined) number(o.width, `object "${o.id}" width`, 0, Number.MAX_VALUE);
  }
  if (o.shape === "mesh") validateMesh(o.mesh, `object "${o.id}" mesh`);
  if (o.instances !== undefined) {
    if (!Array.isArray(o.instances)) fail(`object "${o.id}" instances`, "must be a list.");
    o.instances.forEach((inst, i) => {
      vec3(inst?.position, `object "${o.id}" instances[${i}].position`);
      if (inst.color !== undefined) color(inst.color, `object "${o.id}" instances[${i}].color`);
      if (inst.scale !== undefined) number(inst.scale, `object "${o.id}" instances[${i}].scale`, 0, Number.MAX_VALUE);
      if (inst.rotation !== undefined) vec3(inst.rotation, `object "${o.id}" instances[${i}].rotation`);
    });
  }
}

function validateMesh(m: SceneMesh | undefined, path: string): void {
  if (typeof m !== "object" || m === null) fail(path, "a mesh shape needs a mesh.");
  if (typeof m.version !== "string") fail(`${path}.version`, "must be a string.");
  if (!Array.isArray(m.positions) || m.positions.length % 3 !== 0 || m.positions.some((v) => typeof v !== "number" || !Number.isFinite(v))) fail(`${path}.positions`, "must be finite numbers, three per vertex.");
  const count = m.positions.length / 3;
  if (!Array.isArray(m.indices) || m.indices.length % 3 !== 0 || m.indices.some((i) => !Number.isInteger(i) || i < 0 || i >= count)) fail(`${path}.indices`, "must be vertex indices, three per triangle.");
  if (m.colors !== undefined && (!Array.isArray(m.colors) || m.colors.length !== m.positions.length || m.colors.some((v) => typeof v !== "number" || v < 0 || v > 1))) fail(`${path}.colors`, "must be r, g, b from 0 to 1 for every vertex.");
}

export function validateSceneCamera(camera: unknown): asserts camera is SceneCamera {
  const c = camera as Partial<SceneCamera> | null;
  if (typeof c !== "object" || c === null || (c.kind !== "perspective" && c.kind !== "orthographic")) fail("camera.kind", 'must be "perspective" or "orthographic".');
  vec3(c.position, "camera.position");
  vec3(c.target, "camera.target");
  if (c.kind === "perspective") number((c as { fov?: unknown }).fov, "camera.fov", 1, 179);
  else number((c as { height?: unknown }).height, "camera.height", Number.MIN_VALUE, Number.MAX_VALUE);
}

export function validateSceneLight(light: unknown): asserts light is SceneLight {
  const l = light as Partial<SceneLight> | null;
  if (typeof l !== "object" || l === null || (l.kind !== "ambient" && l.kind !== "directional")) fail("light.kind", 'must be "ambient" or "directional".');
  color(l.color, "light.color");
  number(l.intensity, "light.intensity", 0, Number.MAX_VALUE);
  if (l.kind === "directional") vec3((l as { position?: unknown }).position, "light.position");
}

export function validateColor(value: unknown, path = "background"): asserts value is string {
  color(value, path);
}

export const DEFAULT_CAMERA: SceneCamera = { kind: "perspective", fov: 50, position: [0, 0, 20], target: [0, 0, 0] };

export const rendererInterface: InterfaceDefinition = {
  name: "renderer",
  description:
    "Collects submitted SceneObjects during a tick and draws them in its next update; camera, lights, background, and fog persist. Notifies listeners with onDrawn({ objects }) after each draw. Invalid input throws a TypeError.",
  actions: {
    submit: {
      description: "Add one object to the next draw. Submit every visible object every tick.",
      payload: { object: { type: "SceneObject", description: "{ id, shape, size, color, emissive?, position, rotation?, opacity?, texture?, uv?, billboard?, unlit?, points?, width?, instances?, mesh? }", required: true } },
    },
    setCamera: {
      description: "Set the camera used from the next draw on.",
      payload: { camera: { type: "SceneCamera", description: "Perspective { fov } or orthographic { height }, with position and target.", required: true } },
    },
    setLight: {
      description: "Add or replace a light by id.",
      payload: {
        id: { type: "string", description: "Light id.", required: true },
        light: { type: "SceneLight", description: "Ambient or directional light.", required: true },
      },
    },
    removeLight: {
      description: "Remove a light by id.",
      payload: { id: { type: "string", description: "Light id.", required: true } },
    },
    setBackground: {
      description: "Set the background color.",
      payload: { color: { type: "string", description: '"#rrggbb"', required: true } },
    },
    setFog: {
      description: "Set distance fog (RenderSettings.fog, linear), or null for none.",
      payload: { fog: { type: "SceneFog | null", description: "{ color, near, far }: things fade into color from near to far.", required: true } },
    },
    pick: {
      description:
        "Find the nearest object of the last draw under a point of the view (GraphicRaycaster / Camera.ScreenPointToRay). Objects are tested by their boxes (rotated, scaled by size; instances one by one; lines are skipped). Replies { hit, id?, point?, distance?, instance? }.",
      payload: {
        x: { type: "number", description: "0 (left) to 1 (right) across the view.", required: true },
        y: { type: "number", description: "0 (top) to 1 (bottom) down the view.", required: true },
        aspect: { type: "number", description: "View width / height; renderers that know their size use their own when it is left out (default 1)." },
        reply: { type: "Reply", description: "Where the answer goes.", required: true },
      },
    },
  },
};

export type Ray = { origin: Vec3; direction: Vec3 };
export type PickHit = { hit: boolean; id?: string; point?: Vec3; distance?: number; instance?: number };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** base + x * kx + y * ky */
const along = (base: Vec3, x: Vec3, kx: number, y: Vec3, ky: number): Vec3 => [base[0] + x[0] * kx + y[0] * ky, base[1] + x[1] * kx + y[1] * ky, base[2] + x[2] * kx + y[2] * ky];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function cameraAxes(camera: SceneCamera): { forward: Vec3; right: Vec3; up: Vec3 } {
  const forward = norm(sub(camera.target, camera.position));
  const right = norm(Math.abs(forward[1]) > 0.999 ? cross(forward, [0, 0, -Math.sign(forward[1])]) : cross(forward, [0, 1, 0]));
  return { forward, right, up: cross(right, forward) };
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Where a world point shows in the view (Camera.WorldToViewportPoint), the inverse of cameraRay: u, v from 0 to 1
 * across and down, and its depth in front of the camera (0 or less: behind it, not shown).
 */
export function projectPoint(camera: SceneCamera, aspect: number, point: Vec3): { u: number; v: number; depth: number } {
  const { forward, right, up } = cameraAxes(camera);
  const d = sub(point, camera.position);
  const depth = dot(d, forward);
  const [x, y] = [dot(d, right), dot(d, up)];
  const [sx, sy] =
    camera.kind === "perspective"
      ? [x / (depth * Math.tan((camera.fov * Math.PI) / 360) * aspect), y / (depth * Math.tan((camera.fov * Math.PI) / 360))]
      : [x / ((camera.height / 2) * aspect), y / (camera.height / 2)];
  return { u: (sx + 1) / 2, v: (1 - sy) / 2, depth };
}

/**
 * The world ray through a point of the view (Camera.ScreenPointToRay): u from 0 (left) to 1 (right), v from
 * 0 (top) to 1 (bottom), aspect = width / height. The camera looks from position at target with +y up, and a
 * perspective fov is vertical, as renderers draw it.
 */
export function cameraRay(camera: SceneCamera, aspect: number, u: number, v: number): Ray {
  const { forward, right, up } = cameraAxes(camera);
  const sx = 2 * u - 1;
  const sy = 1 - 2 * v;
  if (camera.kind === "perspective") {
    const half = Math.tan((camera.fov * Math.PI) / 360);
    return { origin: [...camera.position], direction: norm(along(forward, right, sx * half * aspect, up, sy * half)) };
  }
  const half = camera.height / 2;
  return { origin: along(camera.position, right, sx * half * aspect, up, sy * half), direction: forward };
}

/** Turn a vector by Euler XYZ angles (as three.js does: the matrix Rx·Ry·Rz, so z turns first, then y, then x), or back with inverse. */
function rotate(v: Vec3, r: Vec3 | undefined, inverse = false): Vec3 {
  if (!r) return v;
  let [x, y, z] = v;
  const steps: [number, number][] = inverse ? [[0, -r[0]], [1, -r[1]], [2, -r[2]]] : [[2, r[2]], [1, r[1]], [0, r[0]]];
  for (const [axis, a] of steps) {
    if (a === 0) continue;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (axis === 0) [y, z] = [y * c - z * s, y * s + z * c];
    else if (axis === 1) [x, z] = [x * c + z * s, -x * s + z * c];
    else [x, y] = [x * c - y * s, x * s + y * c];
  }
  return [x, y, z];
}

/** Distance along a ray to a box (center, half extents, rotation), or null when it misses. */
function rayBox(ray: Ray, center: Vec3, half: Vec3, rotation: Vec3 | undefined): number | null {
  const o = rotate(sub(ray.origin, center), rotation, true);
  const d = rotate(ray.direction, rotation, true);
  let near = 0;
  let far = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 3; i++) {
    const h = Math.max(half[i] as number, 0.005);
    const oi = o[i] as number;
    const di = d[i] as number;
    if (Math.abs(di) < 1e-9) {
      if (Math.abs(oi) > h) return null;
      continue;
    }
    let t1 = (-h - oi) / di;
    let t2 = (h - oi) / di;
    if (t1 > t2) [t1, t2] = [t2, t1];
    near = Math.max(near, t1);
    far = Math.min(far, t2);
    if (near > far) return null;
  }
  return near;
}

/** The box an object is tested by: its center offset and half extents in its own (unrotated) frame. */
function pickBox(object: SceneObject): { offset: Vec3; half: Vec3 } {
  const s = object.size;
  if (object.shape === "plane" || object.shape === "disk") return { offset: [0, 0, 0], half: [s[0] / 2, s[1] / 2, 0] };
  if (object.shape === "mesh" && object.mesh && object.mesh.positions.length >= 3) {
    const lo: Vec3 = [Infinity, Infinity, Infinity];
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    const p = object.mesh.positions;
    for (let i = 0; i + 2 < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = (p[i + k] as number) * (s[k] as number);
        lo[k] = Math.min(lo[k] as number, v);
        hi[k] = Math.max(hi[k] as number, v);
      }
    }
    return { offset: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2] };
  }
  return { offset: [0, 0, 0], half: [s[0] / 2, s[1] / 2, s[2] / 2] };
}

/** The nearest object of a frame along a ray (lines are skipped; instances are tested one by one). */
export function pickFrame(objects: SceneObject[], ray: Ray): PickHit {
  let best: PickHit = { hit: false };
  const consider = (id: string, distance: number | null, instance?: number) => {
    if (distance === null || (best.hit && distance >= (best.distance as number))) return;
    const point = along(ray.origin, ray.direction, distance, ray.direction, 0);
    best = { hit: true, id, point, distance, ...(instance === undefined ? {} : { instance }) };
  };
  for (const object of objects) {
    if (object.shape === "line" || object.opacity === 0) continue;
    const box = pickBox(object);
    const at = (offset: Vec3, scale: number, rotation: Vec3 | undefined): number | null => {
        const turned = rotate(box.offset, rotation);
      const center: Vec3 = [offset[0] + turned[0] * scale, offset[1] + turned[1] * scale, offset[2] + turned[2] * scale];
      return rayBox(ray, center, [box.half[0] * scale, box.half[1] * scale, box.half[2] * scale], rotation);
    };
    if (object.instances) {
      object.instances.forEach((inst, i) => {
        const pos = along(object.position, inst.position, 1, inst.position, 0);
        consider(object.id, at(pos, inst.scale ?? 1, inst.rotation ?? object.rotation), i);
      });
    } else consider(object.id, at(object.position, 1, object.rotation));
  }
  return best;
}

/**
 * The bookkeeping every renderer component shares: validate and collect submissions,
 * keep camera, lights, and background, and hand out one SceneFrame per draw.
 */
export class SceneCollector {
  background = "#000000";
  fog: SceneFog | null = null;
  camera: SceneCamera = DEFAULT_CAMERA;
  readonly lights = new Map<string, SceneLight>();
  #objects = new Map<string, SceneObject>();

  submit(object: unknown): void {
    validateSceneObject(object);
    this.#objects.set(object.id, object);
  }
  setCamera(camera: unknown): void {
    validateSceneCamera(camera);
    this.camera = camera;
  }
  setLight(id: unknown, light: unknown): void {
    if (typeof id !== "string" || id === "") throw new TypeError("Invalid scene light id: must be a non-empty string.");
    validateSceneLight(light);
    this.lights.set(id, light);
  }
  removeLight(id: unknown): void {
    if (typeof id === "string") this.lights.delete(id);
  }
  setBackground(value: unknown): void {
    validateColor(value);
    this.background = value;
  }
  setFog(value: unknown): void {
    if (value === null) {
      this.fog = null;
      return;
    }
    const f = value as SceneFog;
    if (typeof f !== "object" || !Number.isFinite(f.near) || !Number.isFinite(f.far) || f.far <= f.near || f.near < 0) throw new TypeError("Invalid fog: must be null or { color, near, far } with 0 <= near < far.");
    validateColor(f.color, "fog.color");
    this.fog = { color: f.color, near: f.near, far: f.far };
  }
  /** The frame to draw now. Submissions start over afterwards; camera, lights, background, and fog stay. */
  take(): SceneFrame {
    const frame = { background: this.background, fog: this.fog, camera: this.camera, lights: [...this.lights.values()], objects: [...this.#objects.values()] };
    this.#objects = new Map();
    this.#last = frame;
    return frame;
  }
  #last: SceneFrame | undefined;
  /** The nearest object of the last drawn frame under a point of the view (see the pick action). */
  pick(x: unknown, y: unknown, aspect: unknown): PickHit {
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError("Invalid pick point: x and y must be finite numbers.");
    const a = typeof aspect === "number" && aspect > 0 ? aspect : 1;
    if (!this.#last) return { hit: false };
    return pickFrame(this.#last.objects, cameraRay(this.#last.camera, a, x, y));
  }
}
