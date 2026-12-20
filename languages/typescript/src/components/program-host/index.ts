// SPDX-License-Identifier: Apache-2.0
import { Component, type ResolvedAddress, type ComponentClass, type Payload, type Reply } from "../../framework/component.js";
import { Program, type ThingSpec } from "../../framework/program.js";
import { fire, type Handler } from "../../interfaces/ui.js";

/** One component of a Thing as data: the component type by its catalog name. */
export type ComponentData = { key: string; type: string; props?: Record<string, unknown> };
/** A Thing as data (what an editor saves). A Thing with enabled false is left out when the project runs. */
export type ThingData = { id: string; tags?: string[]; enabled?: boolean; components: ComponentData[] };
/** A file a project carries (an image, a sound...) as a data: URL. */
export type AssetData = { kind: "image" | "audio" | "file"; data: string };
/**
 * A whole app as data: its Things, prefabs, assets, and where its 3D view goes. A string prop value
 * "asset:<name>" stands for that asset's data: URL (so a picture used many times is stored once).
 */
export type ProjectData = {
  name?: string;
  things: ThingData[];
  prefabs?: Record<string, { tags?: string[]; components: ComponentData[] }>;
  assets?: Record<string, AssetData>;
  /** Data the host entry uses (for example which control the 3D view draws in); the host component keeps it as is. */
  [extra: string]: unknown;
};

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && Object.getPrototypeOf(v) === Object.prototype;
const copy = (v: unknown, assets: Record<string, AssetData> = {}): unknown =>
  Array.isArray(v)
    ? v.map((x) => copy(x, assets))
    : isPlain(v)
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x, assets)]))
      : typeof v === "string" && v.startsWith(ASSET)
        ? (assets[v.slice(ASSET.length)]?.data ?? v)
        : v;
/** How a prop value names an asset. */
export const ASSET = "asset:";

const BRIDGE = { thing: "__host", component: "bridge" };

/** Inside the hosted Program: hands the answers to requests back to the host component. */
class Bridge extends Component {
  answer: (payload: Payload) => void = () => undefined;

  onAnswer(payload: Payload): void {
    this.answer(payload);
  }
}

/**
 * Runs a whole app given as data (a ProjectData) in a Program of its own: the component types are looked up by
 * name in types, so the same project runs in an editor, a preview, or an exported page. Platform Things (ui,
 * renderer, input, audio, editor helpers) stay across reloads; the project's Things are rebuilt on load and stop
 * (those with enabled false are left out).
 * While not running the hosted Program still steps with dt 0, so it draws and answers but does not move.
 *
 * @tags system, editor
 */
export class ProgramHost extends Component {
  /** Component classes by type name (the host entry passes the catalog it ships). */
  types: Record<string, ComponentClass> = {};
  /** Things the host itself provides, kept across reloads (platform I/O, editor helpers). Added before the project. */
  platform: ThingData[] = [];
  /** The app to run. */
  project: ProjectData | null = null;
  /** Step the hosted Program with real time (true) or with dt 0 (false). */
  running = false;
  /** The hosted renderer, for the camera set with setCamera. */
  renderer: ResolvedAddress = { thing: "screen", component: "renderer" };
  /** Sent for errors and notes from the hosted Program: { sender, level: "error" | "info", message }. */
  onLog: Handler | null = null;

  #program: Program | null = null;
  #dirty = false;
  #camera: unknown = null;
  #asked = new Map<number, Reply | undefined>();
  #asks = 0;
  #errors = 0;

  start(): void {
    const program = new Program({ onError: (error) => this.#log("error", error instanceof Error ? error.message : String(error)) });
    this.#program = program;
    program.addThing({ id: BRIDGE.thing, components: [{ key: BRIDGE.component, type: Bridge, props: { answer: (p: Payload) => this.#answer(p) } }] });
    for (const thing of this.platform) this.#add(thing, false);
    this.#build();
  }

  update(dt: number): void {
    const program = this.#program;
    if (!program) return;
    if (this.#dirty) this.#rebuild();
    program.tick(this.running ? dt : 0);
    if (this.#camera) program.send(this.renderer, "setCamera", { camera: this.#camera });
  }

  destroy(): void {
    this.#program?.end();
    this.#program = null;
  }

  /** Run another project (or the same one again from the start); it is built at the next update. */
  load({ project }: { project: ProjectData | null }): void {
    this.project = project;
    this.#dirty = true;
  }

  /** Step with real time. */
  play(): void {
    this.running = true;
  }

  /** Keep the app as it is, without time passing. */
  pause(): void {
    this.running = false;
  }

  /** Stop and put the project back as it was loaded. */
  stop(): void {
    this.running = false;
    this.#dirty = true;
  }

  /** Send a message into the hosted Program (an editor moving what it shows, a test pressing a button). */
  post({ to, action, payload = {} }: { to: ResolvedAddress; action: string; payload?: Payload }): void {
    this.#program?.send(to, action, payload);
  }

  /**
   * Send a request into the hosted Program; its answer comes back to reply.
   * @replies ...: unknown - Whatever the hosted component answers.
   */
  request({ to, action, payload = {}, reply }: { to: ResolvedAddress; action: string; payload?: Payload; reply?: Reply }): void {
    const id = ++this.#asks;
    this.#asked.set(id, reply);
    this.#program?.send(to, action, { ...payload, reply: { to: BRIDGE, action: "onAnswer", context: id } });
  }

  /** Look through this camera instead of the project's (an editor's scene camera); same payload as the renderer's setCamera. */
  setCamera({ camera }: { camera: unknown }): void {
    this.#camera = camera;
    this.#program?.send(this.renderer, "setCamera", { camera });
  }

  /** Look through the project's cameras again (they apply at their next setView or reload). */
  clearCamera(): void {
    this.#camera = null;
  }

  /** From a camera pointed at the host: the background stays the project's. */
  setBackground(): void {}

  /**
   * Answer what is running.
   * @replies running: boolean - Whether time passes.
   * @replies things: string[] - Ids of the project's Things now in the hosted Program.
   * @replies errors: number - Errors since the last load.
   */
  getState({ reply }: { reply?: Reply }): void {
    const own = new Set([BRIDGE.thing, ...this.platform.map((t) => t.id)]);
    this.reply(reply, { running: this.running, things: (this.#program?.thingIds() ?? []).filter((id) => !own.has(id)), errors: this.#errors });
  }

  #answer(payload: Payload): void {
    const { context, ...rest } = payload as Payload & { context?: number };
    if (typeof context !== "number" || !this.#asked.has(context)) return;
    const reply = this.#asked.get(context);
    this.#asked.delete(context);
    this.reply(reply, rest);
  }

  #rebuild(): void {
    const program = this.#program as Program;
    const own = new Set([BRIDGE.thing, ...this.platform.map((t) => t.id)]);
    for (const id of program.thingIds()) if (!own.has(id)) program.destroyThing(id);
    program.tick(0);
    this.#build();
  }

  #build(): void {
    this.#dirty = false;
    this.#errors = 0;
    const project = this.project;
    if (!project) return;
    const program = this.#program as Program;
    for (const [name, prefab] of Object.entries(project.prefabs ?? {})) {
      const components = this.#components(name, prefab.components, true);
      if (components) program.registerPrefab(name, { tags: prefab.tags, components });
    }
    for (const thing of project.things ?? []) if (thing.enabled !== false) this.#add(thing, true);
  }

  #add(thing: ThingData, clone: boolean): void {
    const components = this.#components(thing.id, thing.components, clone);
    if (!components) return;
    try {
      (this.#program as Program).addThing({ id: thing.id, tags: thing.tags, components });
    } catch (error) {
      this.#log("error", `${thing.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Project data is copied so a reload starts from it, not from what the last run changed; platform props are used as given. */
  #components(owner: string, list: ComponentData[], clone: boolean): ThingSpec["components"] | null {
    const out: ThingSpec["components"] = [];
    for (const c of list ?? []) {
      const type = this.types[c.type];
      if (!type) {
        this.#log("error", `${owner}: unknown component type "${c.type}".`);
        return null;
      }
      out.push({ key: c.key, type, props: clone ? (copy(c.props ?? {}, this.project?.assets ?? {}) as Record<string, unknown>) : c.props });
    }
    return out;
  }

  #log(level: "error" | "info", message: string): void {
    if (level === "error") this.#errors++;
    fire((to, a, p) => this.send(to, a, p), this.onLog, "onLog", { sender: this.thingId, level, message });
  }
}

export default ProgramHost;
