// SPDX-License-Identifier: Apache-2.0
import { CameraRig } from "../../languages/typescript/src/components/camera-rig/index.js";
import { PlayableDirector } from "../../languages/typescript/src/components/playable-director/index.js";
import { Spline } from "../../languages/typescript/src/components/spline/index.js";
import { SplineAnimate } from "../../languages/typescript/src/components/spline-animate/index.js";
import { AspectRatioFitter } from "../../languages/typescript/src/components/aspect-ratio-fitter/index.js";
import { CanvasGroup } from "../../languages/typescript/src/components/canvas-group/index.js";
import { CheckBox } from "../../languages/typescript/src/components/check-box/index.js";
import { ContentSizeFitter } from "../../languages/typescript/src/components/content-size-fitter/index.js";
import { EventSystem } from "../../languages/typescript/src/components/event-system/index.js";
import { EventTrigger, type TriggerEvent } from "../../languages/typescript/src/components/event-trigger/index.js";
import { Image } from "../../languages/typescript/src/components/image/index.js";
import { Label } from "../../languages/typescript/src/components/label/index.js";
import { Mask } from "../../languages/typescript/src/components/mask/index.js";
import { Panel } from "../../languages/typescript/src/components/panel/index.js";
import { PhysicsRaycaster } from "../../languages/typescript/src/components/physics-raycaster/index.js";
import { ToggleGroup } from "../../languages/typescript/src/components/toggle-group/index.js";
import { AudioListener } from "../../languages/typescript/src/components/audio-listener/index.js";
import { AudioReverbZone } from "../../languages/typescript/src/components/audio-reverb-zone/index.js";
import { AudioSource } from "../../languages/typescript/src/components/audio-source/index.js";
import { NavAgent } from "../../languages/typescript/src/components/nav-agent/index.js";
import { NavLink } from "../../languages/typescript/src/components/nav-link/index.js";
import { NavMesh } from "../../languages/typescript/src/components/nav-mesh/index.js";
import { NavObstacle } from "../../languages/typescript/src/components/nav-obstacle/index.js";
import { Terrain } from "../../languages/typescript/src/components/terrain/index.js";
import { Tilemap } from "../../languages/typescript/src/components/tilemap/index.js";
import { WindZone } from "../../languages/typescript/src/components/wind-zone/index.js";
import { Animation } from "../../languages/typescript/src/components/animation/index.js";
import { Animator } from "../../languages/typescript/src/components/animator/index.js";
import { Constraint } from "../../languages/typescript/src/components/constraint/index.js";
import { LineRenderer } from "../../languages/typescript/src/components/line-renderer/index.js";
import { LodGroup } from "../../languages/typescript/src/components/lod-group/index.js";
import { ParticleSystem } from "../../languages/typescript/src/components/particle-system/index.js";
import { ButtonGroup } from "../../languages/typescript/src/components/button-group/index.js";
import { Camera } from "../../languages/typescript/src/components/camera/index.js";
import { CharacterController } from "../../languages/typescript/src/components/character-controller/index.js";
import { Collider } from "../../languages/typescript/src/components/collider/index.js";
import { Control } from "../../languages/typescript/src/components/control/index.js";
import { DestroyOnHit } from "../../languages/typescript/src/components/destroy-on-hit/index.js";
import { Effector } from "../../languages/typescript/src/components/effector/index.js";
import { Joint } from "../../languages/typescript/src/components/joint/index.js";
import { Light } from "../../languages/typescript/src/components/light/index.js";
import { RenderSettings } from "../../languages/typescript/src/components/render-settings/index.js";
import { PhysicsWorld } from "../../languages/typescript/src/components/physics-world/index.js";
import { Rigidbody } from "../../languages/typescript/src/components/rigidbody/index.js";
import { ShapeRenderer } from "../../languages/typescript/src/components/shape-renderer/index.js";
import { StatusBar } from "../../languages/typescript/src/components/status-bar/index.js";
import { Transform } from "../../languages/typescript/src/components/transform/index.js";
import { Viewport3d } from "../../languages/typescript/src/components/viewport-3d/index.js";
import type { PropsOf } from "../../languages/typescript/src/framework/component.js";
import { type ComponentSpec, Program, type ProgramOptions, type ThingSpec, use } from "../../languages/typescript/src/framework/program.js";
import { synthWav } from "../../languages/typescript/src/interfaces/audio.js";
import type { SceneShape } from "../../languages/typescript/src/interfaces/renderer.js";
import { CARD_HOME, GEMS, SCENES, SceneDirector, WAYPOINTS } from "./components/scene-director/index.js";

/**
 * The scene gallery: Unity-style scenes built from the Unity-benchmark components, one area per stage
 * (2D physics at x = 0, 3D physics at x = 100, animation and effects at x = 200, audio at x = 300, world and
 * navigation at x = 400, UI and events at x = 500 with an HTML overlay, direction at x = 600), with a
 * toolbar that cuts the camera between them. The host picks the ui, the renderer (drawing in the "view"
 * control), the input, and the audio output.
 */
export type SceneHost = { ui: ComponentSpec; renderer: ComponentSpec; input: ComponentSpec; audio: ComponentSpec; program?: ProgramOptions };

type V = [number, number, number];
type Look = { shape: SceneShape; size: V; color: string; opacity?: number; emissive?: string };

/** A visible physics object: transform, collider, (rigidbody), and a shape renderer. */
function solid(id: string | undefined, world: string, pose: { x: number; y: number; z?: number; rz?: number }, collider: PropsOf<Collider>, look: Look, body?: PropsOf<Rigidbody>, extra: ComponentSpec[] = []): ThingSpec {
  const W = { thing: world, component: "world" };
  return {
    ...(id ? { id } : {}),
    components: [
      use("transform", Transform, { x: pose.x, y: pose.y, z: pose.z ?? 0, rz: pose.rz ?? 0 }),
      use("collider", Collider, { world: W, isStatic: !body, ...collider }),
      ...(body ? [use("body", Rigidbody, { world: W, ...body })] : []),
      use("look", ShapeRenderer, look),
      ...extra,
    ],
  };
}

const P2 = "physics2d";
const P3 = "physics3d";

/** An SVG image as a data: URL (textures that work offline). */
const svg = (body: string, w = 64, h = 64) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
/** A four-frame sprite sheet (a coin turning), 4 × 1. */
export const COIN_SHEET = svg([0, 1, 2, 3].map((i) => `<ellipse cx="${32 + i * 64}" cy="32" rx="${[28, 18, 6, 18][i]}" ry="28" fill="#f4d03f" stroke="#b7950b" stroke-width="4"/>`).join(""), 256, 64);
const TREE = svg('<polygon points="32,4 58,52 6,52" fill="#27ae60"/><rect x="27" y="50" width="10" height="12" fill="#7e5109"/>');
const STAR = svg('<polygon points="32,2 39,24 62,24 43,38 50,60 32,46 14,60 21,38 2,24 25,24" fill="#ffffff"/>');

/** Stage B: an animator-driven robot, sprites, billboards, constraints, particles, lines, trails, and LOD (x around 200). */
function animationThings(): ThingSpec[] {
  const X = 200;
  const robotClips = {
    idle: { duration: 2, loop: true, tracks: [{ action: "setRotation", property: "rz", keys: [[0, 0], [1, 0.04], [2, 0]] as [number, number][] }, { action: "setPosition", property: "y", keys: [[0, 1.2], [1, 1.25], [2, 1.2]] as [number, number][] }] },
    walk: { duration: 0.8, loop: true, tracks: [{ action: "setRotation", property: "rz", keys: [[0, -0.15], [0.4, 0.15], [0.8, -0.15]] as [number, number][] }, { action: "setPosition", property: "y", keys: [[0, 1.2], [0.2, 1.45], [0.4, 1.2], [0.6, 1.45], [0.8, 1.2]] as [number, number][] }] },
    run: { duration: 0.4, loop: true, tracks: [{ action: "setRotation", property: "rz", keys: [[0, -0.3], [0.2, 0.3], [0.4, -0.3]] as [number, number][] }, { action: "setPosition", property: "y", keys: [[0, 1.2], [0.1, 1.7], [0.2, 1.2], [0.3, 1.7], [0.4, 1.2]] as [number, number][] }] },
    jump: { duration: 0.8, tracks: [{ action: "setPosition", property: "y", keys: [[0, 1.2], [0.4, 3.2], [0.8, 1.2]] as [number, number][], interpolation: "quadratic" as const }, { action: "setRotation", property: "rz", keys: [[0, 0], [0.8, 6.283]] as [number, number][] }], events: [{ time: 0.4, target: { thing: "sparkles", component: "ps" }, action: "emit", payload: { count: 25 } }] },
  };
  return [
    { id: "stageB", components: [use("transform", Transform, { x: X, y: -0.25 }), use("look", ShapeRenderer, { shape: "box", size: [22, 0.5, 10], color: "#2c3e50" })] },
    // The robot: an Animator with a blend tree (stand / walk / run by speed) and a jump trigger; its head follows by a parent constraint.
    {
      id: "robot",
      components: [
        use("transform", Transform, { x: X - 4, y: 1.2 }),
        use("look", ShapeRenderer, { shape: "box", size: [1, 1.4, 0.8], color: "#5dade2" }),
        use("animator", Animator, {
          clips: robotClips,
          states: [{ name: "move", motion: { blend: "speed", clips: [{ threshold: 0, clip: "idle" }, { threshold: 1, clip: "walk" }, { threshold: 2, clip: "run" }] } }, { name: "jump", motion: "jump" }],
          transitions: [{ from: "Any", to: "jump", conditions: [{ parameter: "jump", mode: "if" }] }, { from: "jump", to: "move", hasExitTime: true, exitTime: 1, duration: 0.15 }],
          parameters: { speed: 0, jump: false },
        }),
      ],
    },
    { id: "robotHead", components: [use("transform", Transform), use("look", ShapeRenderer, { shape: "sphere", size: [0.8, 0.8, 0.8], color: "#aed6f1" }), use("follow", Constraint, { kind: "parent", sources: [{ thing: "robot" }], offset: [0, 1.15, 0] })] },
    // A fly circling on a path; eyes (2D look-at) and a turret (3D look-at) follow it. Its trail is a TrailRenderer.
    { id: "fly", components: [use("transform", Transform, { x: X, y: 4 }), use("look", ShapeRenderer, { shape: "sphere", size: [0.3, 0.3, 0.3], color: "#f5b041", emissive: "#7e5109" }), use("path", Animation, { target: { component: "transform" }, action: "setPosition", kind: "path", properties: ["x", "y"], path: [[X - 3, 4], [X, 6], [X + 3, 4], [X, 2.5], [X - 3, 4]], duration: 5, loop: true, interpolation: "sinusoidal", animationType: "inOut", enabled: true }), use("trail", LineRenderer, { trail: true, trailTime: 0.8, width: 0.08, color: "#f5b041" })] },
    ...[-0.35, 0.35].map((dx, i) => ({ id: `eye${i}`, components: [use("transform", Transform, { x: X + 6 + dx, y: 3 }), use("ball", ShapeRenderer, { shape: "sphere", size: [0.6, 0.6, 0.6], color: "#ffffff" }), use("pupil", ShapeRenderer, { shape: "sphere", size: [0.25, 0.25, 0.25], color: "#000000", offset: [0, 0, 0.3] }), use("look", Constraint, { kind: "lookAt", sources: [{ thing: "fly" }] })] })),
    { id: "turretBase", components: [use("transform", Transform, { x: X + 6, y: 0.4, z: 2 }), use("body", ShapeRenderer, { shape: "cylinder", size: [0.9, 0.8, 0.9], color: "#7f8c8d" })] },
    { id: "turret", components: [use("transform", Transform, { x: X + 6, y: 1, z: 2 }), use("barrel", ShapeRenderer, { shape: "box", size: [0.25, 0.25, 1.6], color: "#566573" }), use("aim", Constraint, { kind: "lookAt", sources: [{ thing: "fly" }] })] },
    // Sprites: a four-frame coin played by an Animator, and billboard trees.
    { id: "coinSprite", components: [use("transform", Transform, { x: X - 7, y: 3 }), use("sprite", ShapeRenderer, { shape: "plane", size: [1.2, 1.2, 1], texture: COIN_SHEET, columns: 4, rows: 1, unlit: true }), use("animator", Animator, { clips: { spin: { duration: 0.6, loop: true, tracks: [{ target: { component: "sprite" }, action: "setSprite", property: "frame", keys: [[0, 0], [0.15, 1], [0.3, 2], [0.45, 3], [0.6, 4]], interpolation: "step" }] } }, states: [{ name: "spin", motion: "spin" }] })] },
    ...[-9, -8, 8.5, 9.5].map((dx, i) => ({ id: `tree${i}`, components: [use("transform", Transform, { x: X + dx, y: 1.2, z: -3 + (i % 2) }), use("sprite", ShapeRenderer, { shape: "plane", size: [2, 2.4, 1], texture: TREE, billboard: true, unlit: true })] })),
    // Particles: a fountain (gravity, floor bounce), fire (color and size over lifetime), and star sparkles (textured billboards).
    { id: "fountain", components: [use("transform", Transform, { x: X - 2, y: 0 }), use("ps", ParticleSystem, { emissionRate: 60, startSpeed: 6, angle: 12, startLifetime: 2, gravityModifier: 1, floorY: 0, bounce: 0.3, startSize: 0.12, endSize: 0.06, startColor: "#5dade2", endColor: "#d6eaf8", particleShape: "sphere" })] },
    { id: "fire", components: [use("transform", Transform, { x: X + 2.5, y: 0 }), use("ps", ParticleSystem, { emissionRate: 50, startSpeed: 1.2, angle: 20, radius: 0.3, startLifetime: 1.1, startSize: 0.45, endSize: 0, startColor: "#f9e79f", endColor: "#c0392b", particleShape: "sphere" })] },
    { id: "sparkles", components: [use("transform", Transform, { x: X - 4, y: 2.5 }), use("ps", ParticleSystem, { emissionRate: 0, shape: "sphere", startSpeed: 3, startLifetime: 0.8, startSize: 0.35, endSize: 0, gravityModifier: 0.3, spin: 360, startColor: "#f7dc6f", particleShape: "plane", texture: STAR })] },
    // A LineRenderer outline (looped) and a LOD sphere moving toward and away from the camera.
    { id: "outline", components: [use("transform", Transform, { x: X - 9, y: 4.5 }), use("line", LineRenderer, { points: [[0, 0, 0], [1.5, 0, 0], [1.5, 1.5, 0], [0, 1.5, 0]], useWorldSpace: false, loop: true, width: 0.06, color: "#58d68d" })] },
    {
      id: "lodBall",
      components: [
        use("transform", Transform, { x: X + 9, y: 2 }),
        use("high", ShapeRenderer, { shape: "sphere", size: [1.2, 1.2, 1.2], color: "#e74c3c" }),
        use("low", ShapeRenderer, { shape: "box", size: [1, 1, 1], color: "#922b21" }),
        use("lod", LodGroup, { levels: [{ distance: 20, renderers: ["high"] }, { distance: 32, renderers: ["low"] }] }),
        use("move", Animation, { target: { component: "transform" }, action: "setPosition", property: "z", from: 0, to: -22, duration: 4, autoReverse: true, loop: true, interpolation: "sinusoidal", animationType: "inOut", enabled: true }),
      ],
    },
  ];
}

/** Offline clips for stage C, synthesized as WAV data: URLs. */
const C = [262, 294, 330, 349, 392, 440, 494, 523];
export const CLIPS = {
  music: synthWav([0, 2, 4, 2, 5, 4, 2, 0, 4, 5, 7, 5, 4, 2, 1, 0].map((n) => ({ hz: C[n % 8] as number, seconds: 0.25, wave: "triangle" as const, volume: 0.5 }))),
  engine: synthWav([{ hz: 70, seconds: 1, wave: "saw", volume: 0.5 }]),
  drip: synthWav([{ hz: 1400, glide: 500, seconds: 0.12, volume: 0.6 }, { hz: 0, seconds: 0.9 }]),
  chime: synthWav([{ hz: 880, seconds: 0.35 }, { hz: 1320, seconds: 0.6, volume: 0.4 }]),
};

/** Stage C: a radio (2D music), a car whose engine pans and fades as it drives by, a dripping cave with reverb, and a walker who hears it (x around 300). */
function audioThings(): ThingSpec[] {
  const X = 300;
  return [
    { id: "stageC", components: [use("transform", Transform, { x: X, y: -0.25 }), use("look", ShapeRenderer, { shape: "box", size: [26, 0.5, 10], color: "#3d566e" })] },
    // The listener walks between the open air and the cave; its ears are an AudioListener.
    { id: "walker", components: [use("transform", Transform, { x: X - 6, y: 1 }), use("look", ShapeRenderer, { shape: "capsule", size: [0.8, 1.8, 0.8], color: "#f0b27a" }), use("ears", AudioListener), use("walk", Animation, { target: { component: "transform" }, action: "setPosition", property: "x", from: X - 6, to: X + 8, duration: 7, autoReverse: true, loop: true, interpolation: "sinusoidal", animationType: "inOut", enabled: true })] },
    // A radio playing music flat (2D) through the "music" mixer group.
    { id: "radio", components: [use("transform", Transform, { x: X - 9, y: 0.6, z: -2 }), use("look", ShapeRenderer, { shape: "box", size: [1.6, 1, 0.6], color: "#a569bd" }), use("sound", AudioSource, { clip: CLIPS.music, loop: true, volume: 0.35, group: "music" })] },
    // A car driving back and forth across the front; its engine is a 3D source with a low-pass filter.
    { id: "car", components: [use("transform", Transform, { x: X - 10, y: 0.5, z: 3 }), use("look", ShapeRenderer, { shape: "box", size: [2, 0.8, 1.1], color: "#e74c3c" }), use("engine", AudioSource, { clip: CLIPS.engine, loop: true, volume: 0.5, spatialBlend: 1, minDistance: 1, maxDistance: 12, rolloff: "linear", group: "sfx", filters: [{ kind: "lowpass", cutoff: 900 }] }), use("drive", Animation, { target: { component: "transform" }, action: "setPosition", property: "x", from: X - 11, to: X + 11, duration: 5, autoReverse: true, loop: true, interpolation: "linear", enabled: true })] },
    // The cave: a reverb zone (the see-through dome) with water dripping inside.
    { id: "cave", components: [use("transform", Transform, { x: X + 7, y: 0 }), use("look", ShapeRenderer, { shape: "sphere", size: [8, 8, 8], color: "#1abc9c", opacity: 0.15 }), use("zone", AudioReverbZone, { preset: "cave", minDistance: 2.5, maxDistance: 5 })] },
    { id: "drip", components: [use("transform", Transform, { x: X + 7, y: 3 }), use("look", ShapeRenderer, { shape: "sphere", size: [0.2, 0.3, 0.2], color: "#85c1e9" }), use("sound", AudioSource, { clip: CLIPS.drip, loop: true, volume: 0.6, spatialBlend: 1, minDistance: 1, maxDistance: 12, rolloff: "linear", group: "sfx", filters: [{ kind: "echo", delay: 0.18, decay: 0.35, wet: 0.4 }] })] },
    // A bell rung from the toolbar (PlayOneShot).
    { id: "bell", components: [use("transform", Transform, { x: X, y: 3.5, z: -3 }), use("look", ShapeRenderer, { shape: "cone", size: [1, 1.2, 1], color: "#f4d03f", emissive: "#5a4500" }), use("sound", AudioSource, { clip: CLIPS.chime, playOnAwake: false, spatialBlend: 1, minDistance: 3, maxDistance: 30, group: "sfx" })] },
  ];
}

/** Stage D's maze (a tilemap on the xz plane): rows go along +z from z = −9, columns along +x from x = 419. */
export const MAZE = [
  "################",
  "...............#",
  "#.####.#####.#.#",
  "#.#....#.....#.#",
  "#.#.####.###.#.#",
  "#......#...#...#",
  "####.#.###.#####",
  "#....#.....#...#",
  "#.####.#####.#.#",
  "..............#",
  "#.######.#####.#",
  "#........#.....#",
  "#.####.#.#.###.#",
  "#....#.#...#...#",
  "####.#.#####.###",
  "#....#.........#",
  "...............#",
  "################",
].map((row) => row.padEnd(16, "#"));
const MAZE_AT: [number, number] = [419, -9];

/** Stage D: a terrain with trees and wind-blown grass, a maze tilemap, a navmesh, agents, a moving obstacle, a plank link, and smoke in the wind (x around 400). */
function worldThings(): ThingSpec[] {
  const W = { thing: P3, component: "world" };
  const N = { thing: "navmesh", component: "navmesh" };
  const arrived = { thing: "director", component: "director", action: "onAgentArrived" };
  const at = (x: number, z: number): [number, number, number] => [x, 0, z];
  return [
    { id: "wind", components: [use("transform", Transform, { x: 400, y: 5 }), use("wind", WindZone, { direction: [1, 0, 0.3], main: 1.2, turbulence: 0.6, pulseMagnitude: 0.4, pulseFrequency: 0.2 })] },
    {
      id: "land",
      components: [
        use("transform", Transform, { x: 400, y: 0, z: 0 }),
        use("collider", Collider, { world: W, isStatic: true, layer: "ground" }),
        use("terrain", Terrain, { size: [36, 5, 36], resolution: 41, noise: { seed: 5, scale: 3, octaves: 4, edgeFalloff: 0.25 }, trees: { count: 45, minHeight: 0.12, maxHeight: 0.6, seed: 7, color: "#2e7d32", size: 1.5 }, grass: { count: 400, minHeight: 0.04, maxHeight: 0.45, seed: 11, color: "#82e0aa" }, windZones: [{ thing: "wind", component: "wind" }] }),
      ],
    },
    { id: "maze", components: [use("transform", Transform, { x: MAZE_AT[0], y: 0, z: MAZE_AT[1] }), use("tiles", Tilemap, { plane: "xz", rows: MAZE, world: W, palette: { "#": { color: "#7f8c8d", solid: true, height: 1.6, layer: "obstacle" }, ".": { color: "#d5dbdb", solid: true, height: 0.1, layer: "ground" } } })] },
    { id: "navmesh", components: [use("transform", Transform, { x: 408, y: 0, z: 0 }), use("navmesh", NavMesh, { size: [56, 36], cellSize: 0.6, agentRadius: 0.35, maxSlope: 35, groundLayers: ["ground"], obstacleLayers: ["obstacle"], world: W })] },
    // A cart going up and down the maze's south corridor: a carving obstacle the agents path around.
    { id: "cart", components: [use("transform", Transform, { x: 421, y: 0.5, z: 7.5 }), use("look", ShapeRenderer, { shape: "box", size: [1.2, 0.9, 0.8], color: "#e67e22" }), use("obstacle", NavObstacle, { size: [1.2, 0.8], navMesh: N }), use("drive", Animation, { target: { component: "transform" }, action: "setPosition", property: "x", from: 421, to: 433, duration: 6, autoReverse: true, loop: true, interpolation: "sinusoidal", animationType: "inOut", enabled: true })] },
    // A plank over a maze wall: an off-mesh link.
    { id: "plank", components: [use("transform", Transform, { x: 422.5, y: 0.1, z: 1.5 }), use("look", ShapeRenderer, { shape: "box", size: [0.8, 0.12, 2.6], color: "#a0522d", offset: [0, 1.65, 0] }), use("link", NavLink, { from: [0, 0, -1], to: [0, 0, 1], navMesh: N })] },
    // Smoke from the maze's chimney, blown by the wind.
    { id: "chimney", components: [use("transform", Transform, { x: 420.5, y: 1.7, z: -8.5 }), use("look", ShapeRenderer, { shape: "cylinder", size: [0.6, 1.2, 0.6], color: "#922b21", offset: [0, -0.6, 0] }), use("ps", ParticleSystem, { emissionRate: 25, startSpeed: 1.5, angle: 10, startLifetime: 3, startSize: 0.4, endSize: 1.1, startColor: "#d5d8dc", endColor: "#566573", opacity: 0.7, particleShape: "sphere", windZones: [{ thing: "wind", component: "wind" }], windMultiplier: 0.8 })] },
    // Agents walking between the waypoints.
    ...([["agentRed", "#e74c3c", 392, -14, 3], ["agentBlue", "#3498db", 396, 14, 4], ["agentGold", "#f1c40f", 420.5, -7.5, 0]] as const).map(([id, color, x, z, first]) => ({
      id,
      components: [
        use("transform", Transform, { x, y: 1, z }),
        use("look", ShapeRenderer, { shape: "capsule", size: [0.7, 1.6, 0.7], color }),
        use("nose", ShapeRenderer, { shape: "box", size: [0.3, 0.2, 0.3], color: "#ffffff", offset: [0, 0.4, 0.35] }),
        use("agent", NavAgent, { speed: 3.5, baseOffset: 0.8, radius: 0.35, navMesh: N, destination: at(...(WAYPOINTS[first] as [number, number])), onArrived: arrived }),
      ],
    })),
  ];
}

/** Stage E: gems clicked through the physics raycaster, and an overlay with fitters, a mask, a canvas group, a toggle group, and drag and drop (x around 500). */
function uiThings(): ThingSpec[] {
  const D = { thing: "director", component: "director" };
  const toDirector = (events: TriggerEvent[]) => events.map((event) => ({ event, handler: { ...D, action: "onUiEvent" } }));
  const child = (left: number, top: number, width: number, height: number, style: Record<string, string> = {}) => use("control", Control, { parent: "hud", left, top, width, height, style: { color: "#ecf0f1", ...style } });
  const BANNER = svg('<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#8e44ad"/><stop offset="1" stop-color="#2e86c1"/></linearGradient></defs><rect width="320" height="100" fill="url(#g)"/><text x="160" y="62" font-family="sans-serif" font-size="34" fill="#fff" text-anchor="middle">UI &amp; events</text>', 320, 100);
  return [
    { id: "stageE", components: [use("transform", Transform, { x: 500, y: -0.25 }), use("look", ShapeRenderer, { shape: "box", size: [14, 0.5, 8], color: "#273746" })] },
    ...GEMS.map((id, i) =>
      solid(id, P3, { x: 497 + i * 3, y: 1.4, z: 0 }, i === 1 ? { shape: "sphere", radius: 0.8 } : { shape: "box", size: [1.4, 1.4, 1.4] }, { shape: i === 1 ? "sphere" : "box", size: i === 1 ? [1.6, 1.6, 1.6] : [1.4, 1.4, 1.4], color: ["#e74c3c", "#27ae60", "#3498db"][i] as string }),
    ),
    // The event system, and the raycaster that turns clicks on the 3D view into pointer events on the Things hit (any scene).
    { id: "events", components: [use("event-system", EventSystem)] },
    { id: "rays", components: [use("raycaster", PhysicsRaycaster, { view: "view", mode: "physics", world: { thing: P3, component: "world" }, onPointer: { ...D, action: "onPointer" } })] },
    // The overlay: a rounded (masked) panel that fades in for this scene and grows to fit what it holds.
    {
      id: "hud",
      components: [
        use("control", Control, { left: 16, top: 50, width: 284, height: 40, style: { background: "rgba(20, 24, 31, 0.92)", color: "#ecf0f1", border: "1px solid #5d6d7e" } }),
        use("panel", Panel),
        use("group", CanvasGroup, { alpha: 0, interactable: false, blocksRaycasts: false }),
        use("mask", Mask, { shape: "rounded", radius: 12 }),
        use("fit", ContentSizeFitter, { horizontalFit: "unconstrained", verticalFit: "preferredSize", padding: 5 }),
      ],
    },
    { id: "hudTitle", components: [child(12, 8, 260, 22, { "font-weight": "600" }), use("label", Label, { caption: "Gems · quality · drag and drop" })] },
    { id: "banner", components: [child(12, 34, 260, 40), use("image", Image, { src: BANNER, stretch: "fill", alt: "UI and events" }), use("aspect", AspectRatioFitter, { aspectMode: "widthControlsHeight", aspectRatio: 16 / 5 })] },
    ...["Low", "Mid", "High"].map((caption, i) => ({ id: `q${caption}`, components: [child(12 + i * 88, 124, 84, 24), use("check-box", CheckBox, { caption, onClick: { thing: "quality", component: "toggles", action: "onToggle" } })] })),
    { id: "quality", components: [use("toggles", ToggleGroup, { toggles: ["qLow", "qMid", "qHigh"], active: "qMid", onValueChanged: { ...D, action: "onQuality" } })] },
    // The bin comes before the card, so the card lands on top of it.
    { id: "bin", components: [child(158, 156, 114, 42, { border: "2px dashed #7f8c8d", "border-radius": "6px", "text-align": "center", "line-height": "38px" }), use("label", Label, { caption: "Drop here" }), use("trigger", EventTrigger, { triggers: toDirector(["drop", "pointerEnter", "pointerExit"]) })] },
    {
      id: "card",
      components: [
        use("control", Control, { parent: "hud", left: CARD_HOME[0], top: CARD_HOME[1], width: 110, height: 34, style: { background: "#2e86c1", color: "#fff", "border-radius": "6px", "text-align": "center", "line-height": "34px", cursor: "grab", "user-select": "none", "touch-action": "none" } }),
        use("label", Label, { caption: "Drag me ➜" }),
        use("trigger", EventTrigger, { triggers: toDirector(["beginDrag", "drag", "endDrag", "select", "deselect", "submit", "cancel"]) }),
        use("group", CanvasGroup),
      ],
    },
    { id: "tip", components: [child(12, 208, 40, 20, { color: "#aeb6bf", "white-space": "nowrap" }), use("label", Label, { caption: "Events show up here." }), use("fit", ContentSizeFitter, { maxWidth: 260 })] },
  ];
}

/** Stage F: a train on a spline, orbit and ride cameras, and a timeline show (x around 600). */
function directionThings(): ThingSpec[] {
  const X = 600;
  const SIGN = svg('<rect x="2" y="2" width="124" height="60" rx="10" fill="#c0392b" stroke="#f9e79f" stroke-width="4"/><text x="64" y="44" font-family="sans-serif" font-size="30" font-weight="700" fill="#f9e79f" text-anchor="middle">SHOW!</text>', 128, 64);
  const at = (thing: string, component: string) => ({ thing, component });
  return [
    { id: "stageF", components: [use("transform", Transform, { x: X, y: -0.25 }), use("look", ShapeRenderer, { shape: "box", size: [24, 0.5, 16], color: "#3d7a5f" })] },
    // A closed track with a hill, drawn through its line renderer; the train rides it at an even speed, facing along it.
    { id: "track", components: [use("transform", Transform), use("spline", Spline, { closed: true, knots: [[X - 8, 0.2, 0], [X - 4, 0.2, -5], [X + 4, 1.6, -5], [X + 8, 0.2, 0], [X + 4, 0.2, 5], [X - 4, 1.2, 5]], line: { component: "line" } }), use("line", LineRenderer, { width: 0.15, color: "#bdc3c7", loop: false })] },
    {
      id: "train",
      components: [
        use("transform", Transform, { x: X - 8, y: 0.2 }),
        use("look", ShapeRenderer, { shape: "box", size: [0.9, 0.7, 1.6], color: "#e67e22", offset: [0, 0.4, 0] }),
        use("cab", ShapeRenderer, { shape: "box", size: [0.7, 0.5, 0.6], color: "#2c3e50", offset: [0, 0.95, -0.4] }),
        use("move", SplineAnimate, { spline: at("track", "spline"), speed: 4, loop: "loop" }),
      ],
    },
    // Two camera rigs that take turns: orbiting the stage (drag and wheel on the view) and riding behind the train.
    { id: "orbitRig", components: [use("rig", CameraRig, { mode: "orbit", center: [X, 0, 0], lookOffset: [0, 1, 0], yaw: 20, pitch: 32, distance: 20, minDistance: 6, maxDistance: 40, autoRotate: 6, view: "view", damping: 0.15, active: false })] },
    { id: "rideRig", components: [use("rig", CameraRig, { mode: "follow", target: at("train", "transform"), offset: [0, 2.6, -5.5], rotateWithTarget: true, lookOffset: [0, 0.8, 0], damping: 0.25, active: false })] },
    // The show: a timeline switches a sign on, moves a spotlight, and bursts confetti on its cues.
    { id: "sign", components: [use("transform", Transform, { x: X, y: 4.5, z: -2 }), use("look", ShapeRenderer, { shape: "plane", size: [4, 2, 1], texture: SIGN, billboard: true, unlit: true, visible: false })] },
    { id: "spot", components: [use("transform", Transform, { x: X - 6, y: 1, z: 1 }), use("look", ShapeRenderer, { shape: "sphere", size: [0.8, 0.8, 0.8], color: "#f7dc6f", emissive: "#b7950b" })] },
    { id: "confetti", components: [use("transform", Transform, { x: X, y: 3, z: -2 }), use("ps", ParticleSystem, { emissionRate: 0, shape: "sphere", startSpeed: 5, startLifetime: 1.4, startSize: 0.25, endSize: 0.05, gravityModifier: 0.8, startColor: "#e74c3c", endColor: "#3498db", particleShape: "box" })] },
    {
      id: "show",
      components: [
        use("timeline", PlayableDirector, {
          duration: 4.5,
          wrapMode: "hold",
          onStopped: { thing: "director", component: "director", action: "onShowEnded" },
          tracks: [
            { kind: "activation", target: at("sign", "look"), clips: [{ start: 0.5, end: 4 }] },
            { kind: "value", target: at("spot", "transform"), action: "setPosition", property: "x", keys: [[0, X - 6], [2, X + 6], [4, X - 6]], interpolation: "sinusoidal" },
            { kind: "value", target: at("spot", "transform"), action: "setPosition", property: "y", keys: [[0, 1], [1, 4], [2, 1], [3, 4], [4, 1]], interpolation: "sinusoidal" },
            { kind: "signal", target: at("confetti", "ps"), markers: [{ time: 1, action: "emit", payload: { count: 60 } }, { time: 3, action: "emit", payload: { count: 60 } }] },
            { kind: "signal", target: at("director", "director"), markers: [{ time: 0, action: "onShowCue", payload: { cue: "curtain up" } }, { time: 2, action: "onShowCue", payload: { cue: "half way" } }, { time: 4, action: "onShowCue", payload: { cue: "bow" } }] },
          ],
        }),
      ],
    },
  ];
}

export function sceneThings(): ThingSpec[] {
  const box = (w: number, h: number, d = 1): Look["size"] => [w, h, d];
  return [
    { id: "director", components: [use("director", SceneDirector)] },
    { id: "camera", components: [use("camera", Camera, { ...SCENES.physics2d.camera, background: "#14181f" })] },
    { id: "sun", components: [use("light", Light, { kind: "directional", intensity: 2, position: [4, 10, 12] })] },
    { id: "sky", components: [use("light", Light, { kind: "ambient", color: "#9fb2e0", intensity: 0.9 })] },
    // Unity's RenderSettings: a far linear fog in the background color, so the distant stages fade out.
    { id: "atmosphere", components: [use("settings", RenderSettings, { fog: true, fogColor: "#14181f", fogNear: 60, fogFar: 160 })] },

    // ----- UI frame -----
    { id: "toolbar", components: [use("control", Control, { align: "top", height: 38, style: { "overflow-x": "auto", "white-space": "nowrap", "font-size": "12px" } }), use("buttons", ButtonGroup, { buttons: [{ name: "physics2d", caption: "A 2D", hint: "2D physics", kind: "check", group: "scene", down: true }, { name: "physics3d", caption: "A 3D", hint: "3D physics", kind: "check", group: "scene" }, { name: "animation", caption: "B Animation", hint: "Animation & effects", kind: "check", group: "scene" }, { name: "audio", caption: "C Audio", kind: "check", group: "scene" }, { name: "world", caption: "D World", hint: "World & navigation", kind: "check", group: "scene" }, { name: "ui", caption: "E UI", hint: "UI & events", kind: "check", group: "scene" }, { name: "direction", caption: "F Direction", hint: "Timeline, cameras, splines", kind: "check", group: "scene" }, { name: "sep", kind: "separator" }, { name: "drop", caption: "Drop", hint: "Drop a body / burst particles", icon: "⬇" }, { name: "walk", caption: "Speed", hint: "Robot speed", icon: "🚶" }, { name: "jump", caption: "Jump", hint: "Robot jump", icon: "⤴" }, { name: "sep2", kind: "separator" }, { name: "music", caption: "Music", icon: "♫", kind: "check", down: true }, { name: "filter", caption: "Filter", hint: "Engine low-pass filter", icon: "≈", kind: "check", down: true }, { name: "bell", caption: "Bell", hint: "Ring the bell", icon: "🔔" }, { name: "sep3", kind: "separator" }, { name: "agents", caption: "Agents", hint: "Send the agents on", icon: "➜" }, { name: "gust", caption: "Gust", icon: "🌬", kind: "check" }, { name: "hill", caption: "Hill", hint: "Raise a hill", icon: "⛰" }, { name: "sep4", kind: "separator" }, { name: "ride", caption: "Ride", hint: "Ride behind the train", icon: "🚂", kind: "check" }, { name: "show", caption: "Show", hint: "Play the timeline", icon: "▶" }], onClick: { thing: "director", component: "director", action: "show" } })] },
    { id: "status", components: [use("control", Control, { align: "bottom", height: 24 }), use("status", StatusBar, { simpleText: "Ready" })] },
    { id: "view", components: [use("control", Control, { align: "client" }), use("viewport", Viewport3d, { color: "#14181f" })] },

    // ----- Stage A · 2D physics (x around 0) -----
    { id: P2, components: [use("world", PhysicsWorld, { dimensions: 2 })] },
    solid("ground", P2, { x: 0, y: -0.5 }, { shape: "box", size: box(34, 1) }, { shape: "box", size: box(34, 1, 2), color: "#3a4256" }),
    solid("wallL", P2, { x: -16.5, y: 6 }, { shape: "box", size: box(1, 14) }, { shape: "box", size: box(1, 14, 2), color: "#3a4256" }),
    solid("ramp", P2, { x: -8, y: 5, rz: -0.35 }, { shape: "box", size: box(7, 0.4), friction: 0.2 }, { shape: "box", size: box(7, 0.4, 2), color: "#5c6b8a" }),
    ...[0, 1, 2, 3].map((i) => solid(`crate${i}`, P2, { x: 5, y: 0.5 + i * 1.02 }, { shape: "box", size: box(1, 1) }, { shape: "box", size: box(1, 1, 1), color: "#c8873a" }, { mass: 1 })),
    ...[0, 1, 2].map((i) => solid(`ball${i}`, P2, { x: -10 + i * 1.3, y: 9 + i }, { shape: "circle", radius: 0.45, bounciness: 0.6 }, { shape: "sphere", size: box(0.9, 0.9, 0.9), color: "#4f8cff" }, { mass: 0.5 })),
    solid("pill", P2, { x: -2.5, y: 7, rz: 0.4 }, { shape: "capsule", radius: 0.35, height: 1.6 }, { shape: "capsule", size: box(0.7, 1.6, 0.7), color: "#9b59b6" }, { mass: 1 }),
    // Pendulum: a chain of three bobs on distance joints.
    solid("pin", P2, { x: 9, y: 11 }, { shape: "circle", radius: 0.15, isTrigger: true }, { shape: "sphere", size: box(0.3, 0.3, 0.3), color: "#cccccc" }),
    ...[1, 2, 3].map((i) =>
      solid(`bob${i}`, P2, { x: 9 + i * 1.2, y: 11 }, { shape: "circle", radius: 0.3, layer: "chain" }, { shape: "sphere", size: box(0.6, 0.6, 0.6), color: "#e74c3c" }, { mass: 0.6 }, [
        use("joint", Joint, i === 1 ? { kind: "distance", connectedAnchor: [9, 11, 0], world: { thing: P2, component: "world" } } : { kind: "distance", connectedBody: `bob${i - 1}`, world: { thing: P2, component: "world" } }),
      ]),
    ),
    // Spring: a weight bobbing under a fixed point.
    solid("weight", P2, { x: 14, y: 6 }, { shape: "box", size: box(0.8, 0.8) }, { shape: "box", size: box(0.8, 0.8, 0.8), color: "#16a085" }, { mass: 1, freezeRotation: true }, [
      use("joint", Joint, { kind: "spring", connectedAnchor: [14, 11, 0], distance: 3, frequency: 1.2, dampingRatio: 0.1, world: { thing: P2, component: "world" } }),
    ]),
    // Seesaw: a plank on a hinge at its middle.
    solid("seesaw", P2, { x: 0, y: 2.6 }, { shape: "box", size: box(5, 0.25) }, { shape: "box", size: box(5, 0.25, 1), color: "#d4ac0d" }, { mass: 2 }, [use("joint", Joint, { kind: "hinge", connectedAnchor: [0, 2.6, 0], world: { thing: P2, component: "world" } })]),
    // Updraft (area effector) and a pool (buoyancy effector), drawn as see-through boxes.
    solid("updraft", P2, { x: -13.5, y: 5 }, { shape: "box", size: box(3, 10), isTrigger: true }, { shape: "box", size: box(3, 10, 0.2), color: "#5dade2", opacity: 0.18 }, undefined, [use("effector", Effector, { kind: "area", force: [0, 5, 0], drag: 1.5, world: { thing: P2, component: "world" } })]),
    solid("updraftBall", P2, { x: -13.5, y: 2 }, { shape: "circle", radius: 0.35 }, { shape: "sphere", size: box(0.7, 0.7, 0.7), color: "#f1c40f" }, { mass: 0.4 }),
    solid("pool", P2, { x: 11.5, y: 1.25 }, { shape: "box", size: box(5, 2.5), isTrigger: true }, { shape: "box", size: box(5, 2.5, 0.2), color: "#2e86c1", opacity: 0.3 }, undefined, [use("effector", Effector, { kind: "buoyancy", surfaceLevel: 2.5, density: 3, drag: 2, world: { thing: P2, component: "world" } })]),
    solid("raft", P2, { x: 11.5, y: 4 }, { shape: "box", size: box(1.2, 0.6) }, { shape: "box", size: box(1.2, 0.6, 0.6), color: "#a0522d" }, { mass: 1 }),
    // The character and a coin it can pick up.
    { id: "hero", components: [use("transform", Transform, { x: -4, y: 1 }), use("cc", CharacterController, { radius: 0.4, height: 1.6, world: { thing: P2, component: "world" } }), use("look", ShapeRenderer, { shape: "capsule", size: [0.8, 1.6, 0.8], color: "#2ecc71" })] },
    solid("coin", P2, { x: -7, y: 1 }, { shape: "circle", radius: 0.4, isTrigger: true, layer: "coin" }, { shape: "cylinder", size: box(0.8, 0.15, 0.8), color: "#f4d03f", emissive: "#5a4500" }, undefined, [use("pickup", DestroyOnHit, { layers: ["player"] })]),
    // The laser's beam and hit marker (moved by the director).
    { id: "laserDot", components: [use("transform", Transform, { x: 0, y: 0 }), use("look", ShapeRenderer, { shape: "sphere", size: [0.35, 0.35, 0.35], color: "#ff3b30", emissive: "#ff3b30" })] },
    { id: "laserBeam", components: [use("transform", Transform), use("line", LineRenderer, { points: [[-15, 9, 0.6], [0, 4, 0.6]], width: 0.06, color: "#ff3b30" })] },

    // ----- Stage A · 3D physics (x around 100) -----
    { id: P3, components: [use("world", PhysicsWorld, { dimensions: 3 })] },
    solid("floor3d", P3, { x: 100, y: -0.5, z: 0 }, { shape: "box", size: [16, 1, 10] }, { shape: "box", size: [16, 1, 10], color: "#3a4256" }),
    ...[0, 1, 2].flatMap((row) => [0, 1, 2 - row].slice(0, 3 - row).map((col) => solid(`p${row}${col}`, P3, { x: 100 - 1 + col * 1.02 + row * 0.51, y: 0.5 + row * 1.01, z: 0 }, { shape: "box", size: [1, 1, 1] }, { shape: "box", size: [1, 1, 1], color: "#c8873a" }, { mass: 1 }))),
    ...[0, 1, 2, 3].map((i) => solid(`orb${i}`, P3, { x: 97 + i * 1.8, y: 5 + i * 1.5, z: (i % 2) - 0.5 }, { shape: "sphere", radius: 0.5, bounciness: 0.5 }, { shape: "sphere", size: [1, 1, 1], color: "#4f8cff" }, { mass: 1 })),
    solid("pill3d", P3, { x: 104, y: 6, z: 1 }, { shape: "capsule", radius: 0.4, height: 1.8 }, { shape: "capsule", size: [0.8, 1.8, 0.8], color: "#9b59b6" }, { mass: 1 }),

    // ----- Stage B · animation and effects (x around 200) -----
    ...animationThings(),

    // ----- Stage C · audio (x around 300) -----
    ...audioThings(),

    // ----- Stage D · world and navigation (x around 400) -----
    ...worldThings(),

    // ----- Stage E · UI and events (x around 500) -----
    ...uiThings(),

    // ----- Stage F · direction (x around 600) -----
    ...directionThings(),
  ];
}

/** Prefabs the Drop button spawns. */
export function scenePrefabs(): Record<string, Omit<ThingSpec, "id">> {
  return {
    ball2d: solid(undefined, P2, { x: 0, y: 14 }, { shape: "circle", radius: 0.4, bounciness: 0.4 }, { shape: "sphere", size: [0.8, 0.8, 0.8], color: "#5dade2" }, { mass: 0.5 }),
    crate2d: solid(undefined, P2, { x: 0, y: 14 }, { shape: "box", size: [0.9, 0.9, 1] }, { shape: "box", size: [0.9, 0.9, 0.9], color: "#e59866" }, { mass: 1 }),
    ball3d: solid(undefined, P3, { x: 100, y: 10 }, { shape: "sphere", radius: 0.45, bounciness: 0.4 }, { shape: "sphere", size: [0.9, 0.9, 0.9], color: "#5dade2" }, { mass: 1 }),
    crate3d: solid(undefined, P3, { x: 100, y: 10 }, { shape: "box", size: [0.9, 0.9, 0.9] }, { shape: "box", size: [0.9, 0.9, 0.9], color: "#e59866" }, { mass: 1 }),
  };
}

export function createSceneProgram(host: SceneHost): Program {
  const program = new Program(host.program);
  program.addThing({ id: "ui", components: [host.ui] });
  program.addThing({ id: "screen", components: [host.renderer] });
  program.addThing({ id: "input", components: [host.input] });
  program.addThing({ id: "audio", components: [host.audio] });
  for (const [name, spec] of Object.entries(scenePrefabs())) program.registerPrefab(name, spec);
  for (const thing of sceneThings()) program.addThing(thing);
  return program;
}
