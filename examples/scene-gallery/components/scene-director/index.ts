// SPDX-License-Identifier: Apache-2.0
import { type Address, Component } from "../../../../languages/typescript/src/framework/component.js";
import type { Controls } from "../../../../languages/typescript/src/interfaces/input.js";

const at = (thing: string, component: string): Address => ({ thing, component });

/** Stage D's agents and the places they walk between (x, z), on the hills and in the maze. */
export const AGENTS = ["agentRed", "agentBlue", "agentGold"];
export const WAYPOINTS: [number, number][] = [[392, -10], [400, 12], [395, 2], [420.5, -7.5], [433.5, 6.5], [432.5, -1.5], [427.5, 2.5]];
const WAYPOINT_COUNT = WAYPOINTS.length;
/** Stage E's clickable gems, and where the draggable card sits in the overlay. */
export const GEMS = ["gemRed", "gemGreen", "gemBlue"];
export const CARD_HOME: [number, number] = [12, 160];
const BIN_SLOT: [number, number] = [160, 160];
const GEM_COLORS = ["#e74c3c", "#27ae60", "#3498db", "#f1c40f", "#9b59b6", "#ecf0f1"];

/** Where each scene is and how the camera looks at it. */
export const SCENES = {
  physics2d: { label: "2D physics", world: "physics2d", camera: { kind: "orthographic" as const, height: 18, position: [0, 6, 30] as [number, number, number], target: [0, 6, 0] as [number, number, number] } },
  physics3d: { label: "3D physics", world: "physics3d", camera: { kind: "perspective" as const, fov: 45, position: [100, 9, 16] as [number, number, number], target: [100, 1, 0] as [number, number, number] } },
  animation: { label: "Animation & effects", world: "", camera: { kind: "perspective" as const, fov: 50, position: [200, 4, 15] as [number, number, number], target: [200, 2, 0] as [number, number, number] } },
  world: { label: "World & navigation", world: "", camera: { kind: "perspective" as const, fov: 50, position: [408, 32, 38] as [number, number, number], target: [409, 0, 0] as [number, number, number] } },
  audio: { label: "Audio", world: "", camera: { kind: "perspective" as const, fov: 50, position: [300, 6, 17] as [number, number, number], target: [300, 1, 0] as [number, number, number] } },
  direction: { label: "Direction", world: "", camera: { kind: "perspective" as const, fov: 50, position: [600, 10, 18] as [number, number, number], target: [600, 1, 0] as [number, number, number] } },
  ui: { label: "UI & events", world: "", camera: { kind: "perspective" as const, fov: 45, position: [502, 4, 12] as [number, number, number], target: [502, 1.2, 0] as [number, number, number] } },
};
export type SceneName = keyof typeof SCENES;

/**
 * The scene gallery's own glue: cuts the camera between scenes, steers the character from the input,
 * casts the laser every update and moves its marker to the hit, and drops new bodies into the current
 * scene. In stage E it lights the gem under the pointer and recolors clicked ones, moves the dragged card,
 * fades the overlay in and out, and reports pointer, drag, and selection events. In stage F it hands the
 * camera to the orbit or ride rig and plays the timeline show. It reports what happens in
 * the status bar.
 */
export class SceneDirector extends Component {
  scene: SceneName = "physics2d";
  input: Address = { thing: "input", component: "input" };

  #dropped = 0;
  #speed = 0;
  #seed = 12345;
  #ray = "";
  #music = true;
  #filter = true;
  #hearing = "";
  #arrived = 0;
  #legs = new Map<string, number>();
  #gust = false;
  #bakeIn = 0;
  #walkable = 0;
  #wind = 0;
  #poll = 0;
  #pointer = "";
  #clicks = 0;
  #gemColor = new Map<string, number>();
  #quality = "qMid";
  #last = "";
  #card: [number, number] = [...CARD_HOME];
  #ride = false;
  #cue = "";
  #train = 0;
  #showTime = 0;
  #showPlaying = false;

  update(dt: number): void {
    this.send(this.input, "read", { reply: this.replyTo("onControls") });
    // What the walker hears, twice a second, for the status bar.
    this.#poll -= dt;
    if (this.#bakeIn > 0 && --this.#bakeIn === 0) this.send(at("navmesh", "navmesh"), "bake");
    if (this.scene === "world" && this.#poll <= 0) {
      this.#poll = 0.5;
      this.send(at("navmesh", "navmesh"), "getStats", { reply: this.replyTo("onNav") });
      this.send(at("wind", "wind"), "getWind", { reply: this.replyTo("onWind") });
    }
    if (this.scene === "direction" && this.#poll <= 0) {
      this.#poll = 0.5;
      this.send(at("train", "move"), "getState", { reply: this.replyTo("onDirection") });
      this.send(at("show", "timeline"), "getState", { reply: this.replyTo("onDirection") });
    }
    if (this.scene === "audio" && this.#poll <= 0) {
      this.#poll = 0.5;
      this.send(at("car", "engine"), "getState", { reply: this.replyTo("onEngine") });
      this.send(at("audio", "audio"), "getStats", { reply: this.replyTo("onAudio") });
    }
    // The laser: a ray from the left wall, slanting down, in the 2D world.
    this.send(at("physics2d", "world"), "raycast", { origin: [-15, 9, 0], direction: [1, -0.35, 0], maxDistance: 40, reply: this.replyTo("onRay") });
  }

  /** Cut to a scene, or run a toolbar command (from the toolbar: { name }). */
  show({ name }: { name?: string }): void {
    if (name === "drop") return this.drop();
    if (name === "walk") return this.walk();
    if (name === "jump") return this.send(at("robot", "animator"), "setTrigger", { name: "jump" });
    if (name === "music") return this.music();
    if (name === "filter") return this.filter();
    if (name === "bell") return this.send(at("bell", "sound"), "playOneShot", {});
    if (name === "agents") return this.agents();
    if (name === "gust") return this.gust();
    if (name === "hill") return this.hill();
    if (name === "ride") return this.ride();
    if (name === "show") return this.send(at("show", "timeline"), "play");
    if (!name || !(name in SCENES)) return;
    this.scene = name as SceneName;
    this.send(at("camera", "camera"), "setView", SCENES[this.scene].camera);
    // The overlay belongs to stage E: fade it in and let it take input there, fade it out and let clicks through elsewhere.
    this.#rigs();
    const ui = this.scene === "ui";
    this.send(at("hud", "group"), "fade", { to: ui ? 1 : 0, duration: 0.3 });
    this.send(at("hud", "group"), "setProps", { interactable: ui, blocksRaycasts: ui });
    this.#status();
  }

  /** Ride behind the train, or go back to orbiting the stage. */
  ride(): void {
    this.#ride = !this.#ride;
    this.#rigs();
    this.#status();
  }

  /** From the timeline: a cue of the show. */
  onShowCue({ cue }: { cue: string }): void {
    this.#cue = cue;
    this.#status();
  }

  /** From the timeline: the show is over. */
  onShowEnded(): void {
    this.#cue = "ended";
    this.#status();
  }

  /** From the train's spline animation and the timeline: where they are. */
  onDirection({ t, time, playing }: { t?: number; time?: number; playing?: boolean }): void {
    if (t !== undefined) this.#train = t;
    else {
      this.#showTime = time ?? 0;
      this.#showPlaying = !!playing;
      this.#status();
    }
  }

  /** In the direction scene, one rig drives the camera (orbit or ride); elsewhere neither does. */
  #rigs(): void {
    const here = this.scene === "direction";
    this.send(at("orbitRig", "rig"), "setActive", { active: here && !this.#ride });
    this.send(at("rideRig", "rig"), "setActive", { active: here && this.#ride });
  }

  /** From the raycaster: a pointer event on the 3D view, with the Thing under it. */
  onPointer({ event, thing }: { event: string; thing: string }): void {
    if (event === "pointermove" || event === "pointerleave") {
      if (thing === this.#pointer) return;
      if (GEMS.includes(this.#pointer)) this.send(at(this.#pointer, "look"), "setLook", { emissive: "#000000", scale: 1 });
      this.#pointer = thing;
      if (GEMS.includes(thing)) this.send(at(thing, "look"), "setLook", { emissive: "#444444", scale: 1.15 });
    } else if (event === "click" && thing) {
      this.#clicks += 1;
      this.#last = `clicked ${thing}`;
      if (GEMS.includes(thing)) {
        const next = ((this.#gemColor.get(thing) ?? GEMS.indexOf(thing)) + 1) % GEM_COLORS.length;
        this.#gemColor.set(thing, next);
        this.send(at(thing, "look"), "setLook", { color: GEM_COLORS[next] });
      }
    } else return;
    this.#status();
  }

  /** From the toggle group: the quality picked. */
  onQuality({ active }: { active: string }): void {
    this.#quality = active;
    this.#last = `quality ${active.slice(1).toLowerCase()}`;
    this.#status();
  }

  /** From the overlay's event triggers: drags, drops, selection, submit, cancel. */
  onUiEvent({ sender, event, dx, dy, dropped }: { sender: string; event: string; dx?: number; dy?: number; dropped?: string }): void {
    if (event === "beginDrag") this.send(at("card", "group"), "setProps", { alpha: 0.75, blocksRaycasts: false });
    if (event === "drag") {
      this.#card = [this.#card[0] + (dx ?? 0), this.#card[1] + (dy ?? 0)];
      this.send(at("card", "control"), "setBounds", { left: Math.round(this.#card[0]), top: Math.round(this.#card[1]) });
      return;
    }
    if (event === "endDrag") {
      this.#card = dropped === "bin" ? [...BIN_SLOT] : [...CARD_HOME];
      this.send(at("card", "control"), "setBounds", { left: this.#card[0], top: this.#card[1] });
      this.send(at("card", "group"), "setProps", { alpha: 1, blocksRaycasts: true });
      this.send(at("bin", "control"), "setStyle", { style: { "border-color": null } });
    }
    // Hovering the bin only lights its border.
    if (event === "pointerEnter" || event === "pointerExit") return this.send(at("bin", "control"), "setStyle", { style: { "border-color": event === "pointerEnter" ? "#f1c40f" : null } });
    this.#last = event === "endDrag" ? (dropped ? `card dropped on ${dropped}` : "card back home") : `${sender} ${event}`;
    this.send(at("tip", "label"), "setCaption", { caption: `Last event: ${this.#last}` });
    this.#status();
  }

  /** Send every agent on to its next waypoint. */
  agents(): void {
    for (const id of AGENTS) this.#next(id);
  }

  /** Blow hard, or calm down again. */
  gust(): void {
    this.#gust = !this.#gust;
    this.send(at("wind", "wind"), "setProps", { main: this.#gust ? 7 : 1.2 });
  }

  /** Raise a hill on the terrain, then bake the navmesh again once its collider has the new shape. */
  hill(): void {
    this.send(at("land", "terrain"), "raise", { x: 400, z: 13, radius: 5, amount: 3 });
    this.#bakeIn = 3;
  }

  /** From an agent: it arrived, so send it on to the next waypoint. */
  onAgentArrived({ sender }: { sender: string }): void {
    this.#arrived += 1;
    this.#next(sender);
    this.#status();
  }

  /** From the navmesh: how much is walkable. */
  onNav({ walkable }: { walkable: number }): void {
    this.#walkable = walkable;
  }

  /** From the wind zone: how hard it blows. */
  onWind({ strength }: { strength: number }): void {
    this.#wind = strength;
    this.#status();
  }

  #next(id: string): void {
    const leg = ((this.#legs.get(id) ?? AGENTS.indexOf(id)) + 1) % WAYPOINT_COUNT;
    this.#legs.set(id, leg);
    const [x, z] = WAYPOINTS[(leg * 3 + AGENTS.indexOf(id)) % WAYPOINT_COUNT] as [number, number];
    this.send(at(id, "agent"), "setDestination", { position: [x, 0, z] });
  }

  /** Mute or unmute the "music" mixer group. */
  music(): void {
    this.#music = !this.#music;
    this.send(at("audio", "audio"), "setGroupVolume", { group: "music", volume: this.#music ? 1 : 0 });
  }

  /** Switch the engine's low-pass filter on or off. */
  filter(): void {
    this.#filter = !this.#filter;
    this.send(at("car", "engine"), "setProps", { filters: this.#filter ? [{ kind: "lowpass", cutoff: 900 }] : [] });
  }

  /** From the car's engine: how loud and where the walker hears it. */
  onEngine({ gain, pan }: { gain?: number; pan?: number }): void {
    if (gain === undefined || pan === undefined) return;
    const side = Math.abs(pan) < 0.2 ? "ahead" : pan < 0 ? "left" : "right";
    this.#hearing = `engine ${Math.round(gain * 100)}% ${side}`;
  }

  /** From the audio output: the reverb the walker is in. */
  onAudio({ reverb, playing, running }: { reverb: number; playing: number; running: boolean }): void {
    this.#hearing += ` · cave echo ${Math.round(reverb * 100)}% · ${playing} playing${running ? "" : " (click to enable sound)"}`;
    this.#status();
  }

  /** Step the robot's speed: stand → walk → run → stand (the animator's blend tree follows). */
  walk(): void {
    this.#speed = (this.#speed + 1) % 3;
    this.send(at("robot", "animator"), "setFloat", { name: "speed", value: this.#speed });
    this.#status();
  }

  /** Drop a new body into the current scene at a random spot. */
  drop(): void {
    this.#dropped += 1;
    const x = this.#random() * 10 - 5;
    if (this.scene === "animation") {
      this.send(at("sparkles", "ps"), "emit", { count: 40 });
      return this.#status();
    }
    if (this.scene === "physics2d") this.spawn(this.#random() < 0.5 ? "ball2d" : "crate2d", { overrides: { transform: { x, y: 14, rz: this.#random() * 3 } } });
    else this.spawn(this.#random() < 0.5 ? "ball3d" : "crate3d", { overrides: { transform: { x: 100 + x * 0.6, y: 10, z: this.#random() * 4 - 2 } } });
    this.#status();
  }

  /** From the input: steer the character (left / right, fire to jump). */
  onControls({ controls }: { controls: Controls }): void {
    this.send(at("hero", "cc"), "simpleMove", { speed: [controls.move.x * 5, 0, 0] });
    if (controls.fire) this.send(at("hero", "cc"), "jump", { speed: 7 });
  }

  /** From the 2D world: where the laser hits. */
  onRay({ hit, thing, point }: { hit: boolean; thing?: string; point?: [number, number, number] }): void {
    const target = hit && point ? point : [25, 9 - 0.35 * 40, 0];
    this.send(at("laserDot", "transform"), "setPosition", { x: target[0], y: target[1], z: 0.6 });
    this.send(at("laserBeam", "line"), "setPoints", { points: [[-15, 9, 0.6], [target[0], target[1], 0.6]] });
    const now = hit ? (thing ?? "") : "";
    if (now !== this.#ray) {
      this.#ray = now;
      this.#status();
    }
  }

  #status(): void {
    const speed = ["standing", "walking", "running"][this.#speed];
    if (this.scene === "world") {
      this.send(at("status", "status"), "setText", { text: `${SCENES.world.label} · arrivals ${this.#arrived} · walkable cells ${this.#walkable} · wind ${this.#wind.toFixed(1)}${this.#gust ? " (gust)" : ""}` });
      return;
    }
    if (this.scene === "audio") {
      this.send(at("status", "status"), "setText", { text: `${SCENES.audio.label} · ${this.#hearing} · music ${this.#music ? "on" : "off"} · filter ${this.#filter ? "on" : "off"}` });
      return;
    }
    if (this.scene === "direction") {
      this.send(at("status", "status"), "setText", { text: `${SCENES.direction.label} · train ${Math.round(this.#train * 100)}% around · camera ${this.#ride ? "ride" : "orbit (drag, wheel)"} · show ${this.#showPlaying ? `${this.#showTime.toFixed(1)} s` : "stopped"}${this.#cue ? ` · cue: ${this.#cue}` : ""}` });
      return;
    }
    if (this.scene === "ui") {
      this.send(at("status", "status"), "setText", { text: `${SCENES.ui.label} · pointer over ${this.#pointer || "nothing"} · clicks ${this.#clicks} · quality ${this.#quality.slice(1).toLowerCase()} · ${this.#last || "click a gem or drag the card"}` });
      return;
    }
    const text = `${SCENES[this.scene].label} · dropped ${this.#dropped} · laser hits: ${this.#ray || "nothing"} · robot ${speed} · arrows move, Space jumps`;
    this.send(at("status", "status"), "setText", { text });
  }

  #random(): number {
    this.#seed = (this.#seed * 1103515245 + 12345) % 2147483648;
    return this.#seed / 2147483648;
  }
}

export default SceneDirector;
