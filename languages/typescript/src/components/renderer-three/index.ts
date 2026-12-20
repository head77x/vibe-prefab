// SPDX-License-Identifier: Apache-2.0
import {
  Fog,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Euler,
  InstancedMesh,
  type Light,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { type Address, Component, type Reply } from "../../framework/component.js";
import { SceneCollector, type SceneCamera, type SceneLight, type SceneObject, type SceneShape } from "../../interfaces/renderer.js";

/** The part of three.js's WebGLRenderer this component uses. Tests pass a fake to run without a GPU. */
export type ThreeRendererLike = {
  domElement: unknown;
  setSize(width: number, height: number): void;
  setPixelRatio(ratio: number): void;
  render(scene: Scene, camera: Camera): void;
  dispose(): void;
};

/** The element the canvas goes in. Its size decides the drawing size. */
export type RendererContainer = {
  clientWidth: number;
  clientHeight: number;
  appendChild(node: never): unknown;
  removeChild?(node: never): unknown;
};

type Material = MeshStandardMaterial | MeshBasicMaterial;
/** One drawn object: a plain mesh, an instanced batch, a line (a tube with its own geometry), or a custom mesh. */
type MeshEntry = { mesh: Mesh<BufferGeometry, Material>; kind: "mesh" | "instanced" | "line" | "custom"; geometry: string; material: string; texture: string; color: string; emissive: string; capacity: number };

/**
 * A renderer that draws with three.js (WebGL). Implements the renderer interface.
 * It is the only module that imports three.js: to switch engines, replace this component.
 * @implements renderer
 * @tags rendering, renderer, 3d
 */
export class RendererThree extends Component {
  /** Element the canvas is added to; null means document.body (or the containerSelector element). */
  container: RendererContainer | null = null;
  /**
   * CSS selector of the element to draw in, such as '[data-ui-id="viewport"]' for a viewport-3d control.
   * The renderer waits until the element exists and follows its size. Used when container is null.
   */
  containerSelector = "";
  /** Device pixel ratio; 0 means min(devicePixelRatio, 2). */
  pixelRatio = 0;
  /** Makes the three.js renderer; null means a WebGLRenderer with antialiasing. */
  createRenderer: (() => ThreeRendererLike) | null = null;
  /** Notified with onDrawn({ objects }) after each draw. */
  listeners: Address[] = [];

  readonly #collector = new SceneCollector();
  #renderer: ThreeRendererLike | undefined;
  #container: RendererContainer | undefined;
  readonly #scene = new Scene();
  readonly #perspective = new PerspectiveCamera();
  readonly #orthographic = new OrthographicCamera();
  #geometries: Record<SceneShape, BufferGeometry> | undefined;
  readonly #meshes = new Map<string, MeshEntry>();
  /** Capsules of other proportions than 1:1 (a capsule keeps round ends when stretched). */
  readonly #capsules = new Map<string, BufferGeometry>();
  /** Loaded textures by URL (each mesh with a uv rectangle gets its own clone). */
  readonly #textures = new Map<string, Texture>();
  #cameraNow: Camera | undefined;
  #lights: Light[] = [];
  #lightsKey = "";
  #width = 0;
  #height = 0;

  start(): void {
    this.#renderer = this.createRenderer?.() ?? (new WebGLRenderer({ antialias: true }) as unknown as ThreeRendererLike);
    this.#renderer.setPixelRatio(this.pixelRatio || Math.min(globalThis.devicePixelRatio ?? 1, 2));
    this.#attach();
    this.#scene.background = new Color();
    this.#geometries = {
      box: new BoxGeometry(1, 1, 1),
      sphere: new SphereGeometry(0.5, 20, 14),
      cone: new ConeGeometry(0.5, 1, 20),
      cylinder: new CylinderGeometry(0.5, 0.5, 1, 24),
      plane: new PlaneGeometry(1, 1),
      disk: new CircleGeometry(0.5, 32),
      capsule: new CapsuleGeometry(0.5, 0, 8, 20),
      torus: new TorusGeometry(0.375, 0.125, 16, 40),
      line: new TubeGeometry(), // lines build their own tube; this one is never drawn
      mesh: new BufferGeometry(), // custom meshes build their own geometry; this one is never drawn
    };
  }

  update(): void {
    const renderer = this.#renderer as ThreeRendererLike;
    const frame = this.#collector.take();
    if (!this.#container && !this.#attach()) return; // the element to draw in does not exist yet
    this.#resize();
    (this.#scene.background as Color).set(frame.background);
    if (!frame.fog) this.#scene.fog = null;
    else if (this.#scene.fog instanceof Fog) {
      this.#scene.fog.color.set(frame.fog.color);
      [this.#scene.fog.near, this.#scene.fog.far] = [frame.fog.near, frame.fog.far];
    } else this.#scene.fog = new Fog(frame.fog.color, frame.fog.near, frame.fog.far);
    const camera = this.#camera(frame.camera);
    this.#cameraNow = camera;
    this.#syncLights(frame.lights);
    const seen = new Set<string>();
    for (const object of frame.objects) {
      seen.add(object.id);
      this.#syncMesh(object);
    }
    for (const [id, entry] of this.#meshes) {
      if (seen.has(id)) continue;
      this.#drop(id, entry);
    }
    renderer.render(this.#scene, camera);
    for (const listener of this.listeners) this.send(listener, "onDrawn", { objects: frame.objects.length });
  }

  destroy(): void {
    for (const [id, entry] of this.#meshes) this.#drop(id, entry);
    for (const texture of this.#textures.values()) texture.dispose();
    for (const light of this.#lights) light.dispose();
    for (const geometry of Object.values(this.#geometries ?? {})) geometry.dispose();
    for (const geometry of this.#capsules.values()) geometry.dispose();
    this.#renderer?.dispose();
    // Free the WebGL context now; browsers allow only a few at a time (pages that add and remove 3D views need this).
    (this.#renderer as { forceContextLoss?: () => void } | undefined)?.forceContextLoss?.();
    this.#container?.removeChild?.(this.#renderer?.domElement as never);
  }

  submit({ object }: { object: unknown }): void {
    this.#collector.submit(object);
  }
  setCamera({ camera }: { camera: unknown }): void {
    this.#collector.setCamera(camera);
  }
  setLight({ id, light }: { id: unknown; light: unknown }): void {
    this.#collector.setLight(id, light);
  }
  removeLight({ id }: { id: unknown }): void {
    this.#collector.removeLight(id);
  }
  setBackground({ color }: { color: unknown }): void {
    this.#collector.setBackground(color);
  }
  /** Set distance fog ({ color, near, far }), or null for none. */
  setFog({ fog }: { fog: unknown }): void {
    this.#collector.setFog(fog);
  }
  /**
   * Find the nearest object of the last draw under a point of the view (x, y from 0 to 1; aspect defaults to the canvas's).
   * @replies hit: boolean - Whether an object is there.
   * @replies id: string - The object's id.
   * @replies point: [number, number, number] - Where the ray meets its box.
   * @replies distance: number - How far from the camera.
   * @replies instance: number - Which instance, for instanced objects.
   */
  pick({ x, y, aspect, reply }: { x: number; y: number; aspect?: number; reply?: Reply }): void {
    this.reply(reply, this.#collector.pick(x, y, aspect ?? (this.#height > 0 ? this.#width / this.#height : 1)));
  }

  /** Put the canvas in its element; false while a containerSelector element is not there yet. */
  #attach(): boolean {
    const doc = (globalThis as unknown as { document?: { body: RendererContainer; querySelector(s: string): RendererContainer | null } }).document;
    const found = this.container ?? (this.containerSelector ? (doc?.querySelector(this.containerSelector) ?? null) : (doc?.body ?? null));
    if (!found) return false;
    this.#container = found;
    found.appendChild(this.#renderer?.domElement as never);
    return true;
  }

  #resize(): void {
    const container = this.#container as RendererContainer;
    const w = Math.max(1, Math.floor(container.clientWidth));
    const h = Math.max(1, Math.floor(container.clientHeight));
    if (w === this.#width && h === this.#height) return;
    this.#width = w;
    this.#height = h;
    this.#renderer?.setSize(w, h);
  }

  #camera(camera: SceneCamera): Camera {
    const aspect = this.#width / this.#height;
    if (camera.kind === "perspective") {
      const c = this.#perspective;
      Object.assign(c, { fov: camera.fov, aspect, near: 0.1, far: 1000 });
      c.position.set(...camera.position);
      c.lookAt(...camera.target);
      c.updateProjectionMatrix();
      return c;
    }
    const c = this.#orthographic;
    const halfH = camera.height / 2;
    Object.assign(c, { left: -halfH * aspect, right: halfH * aspect, top: halfH, bottom: -halfH, near: 0.1, far: 1000 });
    c.position.set(...camera.position);
    c.lookAt(...camera.target);
    c.updateProjectionMatrix();
    return c;
  }

  #syncLights(lights: SceneLight[]): void {
    const key = JSON.stringify(lights);
    if (key === this.#lightsKey) return;
    this.#lightsKey = key;
    for (const light of this.#lights) {
      this.#scene.remove(light);
      light.dispose();
    }
    this.#lights = lights.map((light) => {
      if (light.kind === "ambient") return new AmbientLight(light.color, light.intensity);
      const directional = new DirectionalLight(light.color, light.intensity);
      directional.position.set(...light.position);
      return directional;
    });
    if (this.#lights.length > 0) this.#scene.add(...this.#lights);
  }

  /** The geometry for an object, and the scale that sizes it. */
  #geometryFor(object: SceneObject): { key: string; geometry: BufferGeometry; scale: [number, number, number] } {
    const geometries = this.#geometries as Record<SceneShape, BufferGeometry>;
    const [w, h, d] = object.size;
    if (object.shape !== "capsule" || w <= 0 || Math.abs(h - w) < 1e-6) return { key: object.shape, geometry: geometries[object.shape], scale: [w, h, d] };
    // Diameter w, total height h: a unit-diameter capsule of length h / w − 1, scaled by w.
    const aspect = Math.max(1, Math.round((h / w) * 20) / 20);
    const key = `capsule:${aspect}`;
    let geometry = this.#capsules.get(key);
    if (!geometry) {
      geometry = new CapsuleGeometry(0.5, aspect - 1, 8, 20);
      this.#capsules.set(key, geometry);
    }
    return { key, geometry, scale: [w, w, d] };
  }

  #drop(id: string, entry: MeshEntry): void {
    this.#scene.remove(entry.mesh);
    entry.mesh.material.map?.dispose();
    entry.mesh.material.dispose();
    if (entry.kind === "line" || entry.kind === "custom") entry.mesh.geometry.dispose();
    if (entry.kind === "instanced") (entry.mesh as unknown as InstancedMesh).dispose();
    this.#meshes.delete(id);
  }

  #syncMesh(object: SceneObject): void {
    const kind: MeshEntry["kind"] = object.shape === "line" ? "line" : object.shape === "mesh" ? "custom" : object.instances ? "instanced" : "mesh";
    const needed = kind === "instanced" ? (object.instances?.length ?? 0) : 1;
    const materialKey = object.unlit ? "basic" : "standard";
    let entry = this.#meshes.get(object.id);
    if (entry && (entry.kind !== kind || entry.material !== materialKey || (kind === "instanced" && needed > entry.capacity))) {
      this.#drop(object.id, entry);
      entry = undefined;
    }
    const look = kind === "line" || kind === "custom" ? null : this.#geometryFor(object);
    if (!entry) {
      const material: Material = object.unlit ? new MeshBasicMaterial() : new MeshStandardMaterial({ roughness: 0.55, metalness: 0.1 });
      if (object.shape === "plane" || object.shape === "disk" || object.shape === "mesh") material.side = DoubleSide;
      const capacity = kind === "instanced" ? Math.max(needed, 16) : 1;
      const geometry = look ? look.geometry : kind === "custom" ? new BufferGeometry() : new TubeGeometry();
      const mesh = kind === "instanced" ? (new InstancedMesh(geometry, material, capacity) as unknown as Mesh<BufferGeometry, Material>) : new Mesh(geometry, material);
      entry = { mesh, kind, geometry: look?.key ?? "", material: materialKey, texture: "", color: "", emissive: "", capacity };
      this.#meshes.set(object.id, entry);
      this.#scene.add(mesh);
    }
    const { mesh } = entry;
    const material = mesh.material;
    if (kind === "line") this.#syncLine(entry, object);
    else if (kind === "custom") this.#syncCustom(entry, object);
    else if (look && entry.geometry !== look.key) {
      entry.geometry = look.key;
      mesh.geometry = look.geometry;
    }
    this.#syncTexture(entry, object);
    // Instances carry their own colors (the material stays white); everything else uses the material color.
    const tint = kind === "instanced" ? "#ffffff" : object.color;
    if (entry.color !== tint) {
      entry.color = tint;
      material.color.set(tint);
    }
    const emissive = object.emissive ?? "#000000";
    if (material instanceof MeshStandardMaterial && entry.emissive !== emissive) {
      entry.emissive = emissive;
      material.emissive.set(emissive);
    }
    const opacity = object.opacity ?? 1;
    const transparent = opacity < 1 || !!object.texture;
    if (material.transparent !== transparent) {
      material.transparent = transparent;
      material.depthWrite = opacity >= 1;
      material.alphaTest = object.texture ? 0.01 : 0;
      material.needsUpdate = true;
    }
    material.opacity = opacity;
    mesh.visible = opacity > 0;
    if (kind === "line") {
      mesh.position.set(0, 0, 0);
      mesh.rotation.set(0, 0, 0);
      mesh.scale.set(1, 1, 1);
      return;
    }
    if (kind === "instanced") return this.#syncInstances(entry, object, look?.scale ?? object.size);
    mesh.position.set(...object.position);
    if (object.billboard && this.#cameraNow) {
      mesh.quaternion.copy(this.#cameraNow.quaternion);
      mesh.rotateZ(object.rotation?.[2] ?? 0);
    } else mesh.rotation.set(...(object.rotation ?? [0, 0, 0]));
    mesh.scale.set(...(look?.scale ?? object.size));
  }

  /** A custom mesh's geometry, rebuilt only when its version changes. */
  #syncCustom(entry: MeshEntry, object: SceneObject): void {
    const m = object.mesh;
    if (!m || entry.geometry === m.version) return;
    entry.geometry = m.version;
    entry.mesh.geometry.dispose();
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(m.positions), 3));
    geometry.setIndex(m.indices);
    if (m.colors) geometry.setAttribute("color", new BufferAttribute(new Float32Array(m.colors), 3));
    geometry.computeVertexNormals();
    entry.mesh.geometry = geometry;
    const material = entry.mesh.material;
    if (material.vertexColors !== !!m.colors) {
      material.vertexColors = !!m.colors;
      material.needsUpdate = true;
    }
  }

  /** The tube through a line's points, rebuilt only when the points or width change. */
  #syncLine(entry: MeshEntry, object: SceneObject): void {
    const points = object.points ?? [];
    const width = object.width ?? 0.05;
    const key = `${width}|${points.map((p) => p.map((v) => v.toFixed(3)).join(",")).join(";")}`;
    if (entry.geometry === key) return;
    entry.geometry = key;
    entry.mesh.geometry.dispose();
    if (points.length < 2) {
      entry.mesh.geometry = new TubeGeometry();
      entry.mesh.visible = false;
      return;
    }
    entry.mesh.geometry = lineGeometry(points, width / 2);
  }

  #syncInstances(entry: MeshEntry, object: SceneObject, scale: [number, number, number]): void {
    const mesh = entry.mesh as unknown as InstancedMesh;
    const instances = object.instances ?? [];
    const m = new Matrix4();
    const q = new Quaternion();
    const e = new Euler();
    const color = new Color();
    const billboard = object.billboard && this.#cameraNow ? this.#cameraNow.quaternion : null;
    instances.forEach((inst, i) => {
      const k = inst.scale ?? 1;
      const r = inst.rotation ?? object.rotation ?? [0, 0, 0];
      if (billboard) q.copy(billboard).multiply(new Quaternion().setFromEuler(e.set(0, 0, r[2])));
      else q.setFromEuler(e.set(r[0], r[1], r[2]));
      m.compose(new Vector3(object.position[0] + inst.position[0], object.position[1] + inst.position[1], object.position[2] + inst.position[2]), q, new Vector3(scale[0] * k, scale[1] * k, scale[2] * k));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, color.set(inst.color ?? object.color));
    });
    mesh.count = instances.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** The texture (and its uv rectangle). Loading needs a page; without one, objects draw untextured. */
  #syncTexture(entry: MeshEntry, object: SceneObject): void {
    const key = object.texture ? `${object.texture}|${object.uv?.join(",") ?? ""}` : "";
    if (entry.texture === key) return;
    entry.texture = key;
    const material = entry.mesh.material;
    material.map?.dispose();
    material.map = null;
    if (object.texture && (globalThis as { document?: unknown }).document) {
      let base = this.#textures.get(object.texture);
      if (!base) {
        base = new TextureLoader().load(object.texture, () => {
          // Clones made before the image arrived need refreshing.
          for (const e of this.#meshes.values()) if (e.mesh.material.map) e.mesh.material.map.needsUpdate = true;
        });
        base.colorSpace = SRGBColorSpace;
        this.#textures.set(object.texture, base);
      }
      const texture = base.clone();
      if (object.uv) {
        const [u0, v0, u1, v1] = object.uv;
        texture.offset.set(u0, v0);
        texture.repeat.set(u1 - u0, v1 - v0);
      }
      texture.needsUpdate = true;
      material.map = texture;
    }
    material.needsUpdate = true;
  }
}

export default RendererThree;

/**
 * A line as one geometry: a cylinder for each straight piece and a ball at each bend, so corners stay closed and
 * keep their thickness (a tube along the whole path samples it evenly, cutting corners and twisting at bends).
 */
export function lineGeometry(points: readonly (readonly number[])[], radius: number): BufferGeometry {
  const v = points.map((p) => new Vector3(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0));
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  const one = new Vector3(1, 1, 1);
  const directions: (Vector3 | null)[] = [];
  for (let i = 1; i < v.length; i++) {
    const [a, b] = [v[i - 1] as Vector3, v[i] as Vector3];
    const length = a.distanceTo(b);
    if (length < 1e-9) {
      directions.push(null);
      continue;
    }
    const direction = b.clone().sub(a).normalize();
    directions.push(direction);
    const piece = new CylinderGeometry(radius, radius, length, 8, 1, false);
    piece.applyMatrix4(new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(up, direction), one));
    parts.push(piece);
  }
  const ball = (at: Vector3) => {
    const joint = new SphereGeometry(radius, 8, 6);
    joint.translate(at.x, at.y, at.z);
    parts.push(joint);
  };
  const known = directions.filter((d): d is Vector3 => d !== null);
  // Bends inside the line (where the direction changes), and the start when the line closes on itself.
  let last: Vector3 | null = null;
  for (let i = 1; i < v.length; i++) {
    const d = directions[i - 1] ?? null;
    if (d && last && last.dot(d) < 0.9999) ball(v[i - 1] as Vector3);
    if (d) last = d;
  }
  const first = known[0];
  if (first && last && v.length > 2 && (v[0] as Vector3).distanceTo(v[v.length - 1] as Vector3) < 1e-9 && last.dot(first) < 0.9999) ball(v[0] as Vector3);
  return mergeParts(parts);
}

/** Indexed geometries (positions and normals) joined into one. */
function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const part of parts) {
    const base = positions.length / 3;
    const position = part.getAttribute("position");
    const normal = part.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
    }
    const index = part.getIndex();
    if (index) for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
    else for (let i = 0; i < position.count; i++) indices.push(base + i);
    part.dispose();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(indices);
  return geometry;
}
