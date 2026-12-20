// SPDX-License-Identifier: Apache-2.0
// Headless tests for the scene gallery: ui-memory, renderer-memory, and scripted input.
import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog } from "../../../languages/typescript/src/catalog.js";
import { AudioMemory } from "../../../languages/typescript/src/components/audio-memory/index.js";
import { InputScripted, type ScriptedFrame } from "../../../languages/typescript/src/components/input-scripted/index.js";
import { RendererMemory } from "../../../languages/typescript/src/components/renderer-memory/index.js";
import { UiMemory } from "../../../languages/typescript/src/components/ui-memory/index.js";
import type { ComponentClass } from "../../../languages/typescript/src/framework/component.js";
import { use } from "../../../languages/typescript/src/framework/program.js";
import { Probe, type Received } from "../../../languages/typescript/src/framework/testing.js";
import { interfaces } from "../../../languages/typescript/src/interfaces/index.js";
import { checkComponent, type ComponentManifest } from "../../../languages/typescript/src/schema.js";
import { SceneDirector } from "../components/scene-director/index.js";
import directorManifest from "../components/scene-director/component.json" with { type: "json" };
import { createSceneProgram, MAZE, scenePrefabs, sceneThings } from "../things.js";

type Frame = { camera: { kind: string; position: number[] }; objects: { id: string; shape: string; position: number[]; rotation?: number[]; points?: number[][]; instances?: unknown[]; uv?: number[]; texture?: string; billboard?: boolean; mesh?: { positions: number[] } }[] };

function setup(frames: ScriptedFrame[] = []) {
  const errors: unknown[] = [];
  const drawn: Frame[] = [];
  const program = createSceneProgram({
    ui: use("ui", UiMemory, { width: 1200, height: 800 }),
    renderer: use("renderer", RendererMemory, { frames: drawn as never, keep: 1 }),
    input: use("input", InputScripted, { frames }),
    audio: use("audio", AudioMemory),
    program: { onError: (e) => errors.push(e) },
  });
  const answers: Received[] = [];
  program.addThing({ id: "answers", components: [{ key: "probe", type: Probe, props: { received: answers } }] });
  let n = 0;
  const ask = async (to: { thing: string; component: string }, action: string, payload: Record<string, unknown> = {}) => {
    const name = `a${n++}`;
    program.send(to, action, { ...payload, reply: { to: { thing: "answers", component: "probe" }, action: name } });
    await program.whenIdle();
    return answers.find((a) => a.action === name)?.payload as Record<string, unknown>;
  };
  const pose = async (thing: string) => (await ask({ thing, component: "transform" }, "getPose")) as { x: number; y: number; z: number; rx: number; ry: number; rz: number } | undefined;
  const run = async (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) program.tick(1 / 60);
    await program.whenIdle();
  };
  return { program, errors, drawn, ask, pose, run };
}

test("the scene gallery's own component matches its manifest", () => {
  assert.deepEqual(checkComponent(SceneDirector as ComponentClass, directorManifest as ComponentManifest, interfaces), []);
});

test("the scene gallery uses every Unity-benchmark component (coverage)", () => {
  const used = new Set([...sceneThings(), ...Object.values(scenePrefabs())].flatMap((t) => t.components.map((c) => c.type)));
  const unity = Object.entries(catalog).filter(([, e]) => e.manifest.tags?.includes("unity"));
  assert.ok(unity.length >= 11, `${unity.length} Unity components`);
  assert.deepEqual(unity.filter(([, e]) => !used.has(e.type)).map(([name]) => name), []);
});

test("stage A · 2D: stacks stand, balls fall, the pendulum swings, effectors push, the laser hits", async () => {
  const g = setup();
  await g.run(4);
  assert.deepEqual(g.errors, []);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(((await g.pose(`crate${i}`))?.y as number) - (0.5 + i)) < 0.08, `crate ${i} stays stacked`);
  for (let i = 0; i < 3; i++) assert.ok(((await g.pose(`ball${i}`))?.y as number) < 3, `ball ${i} fell`);
  const bob = (await g.pose("bob1")) as { x: number; y: number };
  assert.ok(Math.abs(Math.hypot(bob.x - 9, bob.y - 11) - 1.2) < 0.1, "the first bob stays on its rope");
  assert.ok(((await g.pose("updraftBall"))?.y as number) > 4, "the updraft holds the ball up");
  assert.ok(Math.abs(((await g.pose("raft"))?.y as number) - 2.5) < 0.6, `the raft floats (${(await g.pose("raft"))?.y})`);
  const status = (await g.ask({ thing: "ui", component: "ui" }, "inspect", { id: "status" })) as { element: { text: string } };
  assert.match(status.element.text, /laser hits: (?!nothing)/);
  const frame = g.drawn.at(-1) as Frame;
  assert.equal(frame.camera.kind, "orthographic");
  assert.ok(frame.objects.length > 25);
});

test("stage A · the character walks right, picks up nothing on the way left, jumps, and the coin disappears when touched", async () => {
  const walkLeft: ScriptedFrame[] = Array.from({ length: 90 }, () => ({ move: { x: -1 } }));
  const g = setup([...Array.from({ length: 30 }, () => ({})), ...walkLeft, { fire: true }, ...Array.from({ length: 20 }, () => ({}))]);
  await g.run(0.6);
  const start = (await g.pose("hero")) as { x: number; y: number };
  assert.ok(Math.abs(start.y - 0.8) < 0.05, `stands on the ground (${start.y})`);
  await g.run(1.5);
  const after = (await g.pose("hero")) as { x: number; y: number };
  assert.ok(after.x < -6.5, `walked left to ${after.x}`);
  assert.equal(await g.pose("coin"), undefined, "the coin was picked up");
  await g.run(0.2);
  assert.ok(((await g.pose("hero"))?.y as number) > 1.2, "jumped");
});

test("stage A · 3D: the pyramid stands, the orbs settle, the camera cuts, and Drop spawns bodies", async () => {
  const g = setup();
  await g.run(4);
  assert.ok(Math.abs(((await g.pose("p20"))?.y as number) - 2.52) < 0.1, `the pyramid's top stays (${(await g.pose("p20"))?.y})`);
  for (let i = 0; i < 4; i++) assert.ok(((await g.pose(`orb${i}`))?.y as number) < 3.2, `orb ${i} settled`);
  g.program.send({ thing: "director", component: "director" }, "show", { name: "physics3d" });
  g.program.send({ thing: "director", component: "director" }, "show", { name: "drop" });
  await g.run(2);
  const frame = g.drawn.at(-1) as Frame;
  assert.deepEqual([frame.camera.kind, frame.camera.position[0]], ["perspective", 100]);
  const dropped = frame.objects.filter((o) => /^(ball3d|crate3d)-/.test(o.id));
  assert.equal(dropped.length, 1);
  assert.ok((dropped[0]?.position[1] as number) < 3, "the dropped body fell");
  assert.deepEqual(g.errors, []);
});

test("stage B: the robot's animator walks, runs, and jumps; sprites, billboards, constraints, particles, lines, LOD", async () => {
  const g = setup();
  const D = { thing: "director", component: "director" };
  g.program.send(D, "show", { name: "animation" });
  await g.run(1);
  const at = (id: string) => (g.drawn.at(-1) as Frame).objects.find((o) => o.id === id);
  assert.equal((g.drawn.at(-1) as Frame).camera.position[0], 200);
  // Standing: a gentle sway. Running: a big bob.
  const standY: number[] = [];
  for (let i = 0; i < 30; i++) {
    await g.run(1 / 60);
    standY.push((await g.pose("robot"))?.y as number);
  }
  g.program.send(D, "show", { name: "walk" });
  g.program.send(D, "show", { name: "walk" });
  await g.run(0.3);
  const runY: number[] = [];
  for (let i = 0; i < 30; i++) {
    await g.run(1 / 60);
    runY.push((await g.pose("robot"))?.y as number);
  }
  const span = (v: number[]) => Math.max(...v) - Math.min(...v);
  assert.ok(span(standY) < 0.1 && span(runY) > 0.3, `stand sway ${span(standY)}, run bob ${span(runY)}`);
  g.program.send(D, "show", { name: "jump" });
  await g.run(0.4);
  assert.ok(((await g.pose("robot"))?.y as number) > 2.5, "jumped");
  const head = (await g.pose("robotHead")) as { x: number; y: number };
  const body = (await g.pose("robot")) as { x: number; y: number; rz: number };
  assert.ok(Math.hypot(head.x - body.x, head.y - body.y) - 1.15 < 0.2, "the head stays on the body");
  // Sprite sheet frames change; trees face the camera; particles fly; the trail and outline are lines.
  const frames = new Set<string>();
  for (let i = 0; i < 12; i++) {
    await g.run(0.05);
    frames.add(String(at("coinSprite/sprite")?.uv));
  }
  assert.ok(frames.size >= 3, "the coin sprite plays its frames");
  assert.equal(at("tree0/sprite")?.billboard, true);
  assert.ok((at("fountain/ps")?.instances?.length as number) > 50);
  assert.ok((at("fire/ps")?.instances?.length as number) > 20);
  assert.ok((at("sparkles/ps")?.instances?.length as number) > 10, "the jump's animation event made sparkles");
  assert.ok((at("fly/trail")?.points?.length as number) > 5);
  assert.equal(at("outline/line")?.points?.length, 5);
  const eye = (await g.pose("eye0")) as { rx: number; ry: number };
  assert.ok(Math.abs(eye.ry) > 0.05 || Math.abs(eye.rx) > 0.05, "the eyes turn toward the fly");
  // LOD: near → high, far → low.
  const lodSeen = new Set<string>();
  for (let i = 0; i < 90; i++) {
    await g.run(0.1);
    for (const o of (g.drawn.at(-1) as Frame).objects) if (o.id.startsWith("lodBall/")) lodSeen.add(o.id);
  }
  assert.deepEqual([...lodSeen].sort(), ["lodBall/high", "lodBall/low"]);
  // The 2D laser now draws its beam.
  assert.equal(at("laserBeam/line")?.points?.length, 2);
  assert.deepEqual(g.errors, []);
});

test("stage C: the music plays flat, the engine pans and fades as the car drives by, the cave echoes, the bell rings", async () => {
  const g = setup();
  const D = { thing: "director", component: "director" };
  const A = { thing: "audio", component: "audio" };
  g.program.send(D, "show", { name: "audio" });
  await g.run(0.2);
  assert.equal((g.drawn.at(-1) as Frame).camera.position[0], 300);
  const music = (await g.ask({ thing: "radio", component: "sound" }, "getState")) as { playing: boolean; gain: number; pan: number };
  assert.deepEqual([music.playing, music.gain, music.pan], [true, 0.35, 0]);
  // The car drives past the walker: the engine is heard on both sides, louder when near.
  const pans: number[] = [];
  const gains: number[] = [];
  for (let i = 0; i < 50; i++) {
    await g.run(0.2);
    const e = (await g.ask({ thing: "car", component: "engine" }, "getState")) as { gain: number; pan: number };
    pans.push(e.pan);
    gains.push(e.gain);
  }
  assert.ok(Math.min(...pans) < -0.5 && Math.max(...pans) > 0.5, `engine pans ${Math.min(...pans)} … ${Math.max(...pans)}`);
  assert.ok(Math.max(...gains) > 0.3 && Math.min(...gains) < Math.max(...gains) - 0.15, `the engine fades with distance: ${gains.map((v) => v.toFixed(2))}`);
  // The walker goes into the cave and back out: the echo rises and falls.
  const echoes: number[] = [];
  for (let i = 0; i < 30; i++) {
    await g.run(0.5);
    echoes.push(((await g.ask(A, "getStats")) as { reverb: number }).reverb);
  }
  assert.ok(Math.max(...echoes) > 0.5 && Math.min(...echoes) === 0, `cave echo ${Math.min(...echoes)} … ${Math.max(...echoes)}`);
  // Toolbar: mute the music group, switch the engine filter off, ring the bell.
  g.program.send(D, "show", { name: "music" });
  g.program.send(D, "show", { name: "filter" });
  g.program.send(D, "show", { name: "bell" });
  await g.run(0.6);
  assert.equal(((await g.ask({ thing: "radio", component: "sound" }, "getState")) as { gain: number }).gain, 0);
  assert.equal(((await g.ask(A, "getStats")) as { oneShots: number }).oneShots, 1);
  const status = (await g.ask({ thing: "ui", component: "ui" }, "inspect", { id: "status" })) as { element: { text: string } };
  assert.match(status.element.text, /Audio · engine \d+% (left|right|ahead) · cave echo \d+% · \d+ playing · music off · filter off/);
  assert.deepEqual(g.errors, []);
});

test("stage D: terrain, grass in the wind, a maze tilemap, a baked navmesh, agents that walk the maze and hills, a gust, a new hill", async () => {
  const g = setup();
  const D = { thing: "director", component: "director" };
  const N = { thing: "navmesh", component: "navmesh" };
  g.program.send(D, "show", { name: "world" });
  await g.run(1);
  const frame = () => g.drawn.at(-1) as Frame;
  assert.equal(frame().camera.position[0], 408);
  const ids = new Set(frame().objects.map((o) => o.id));
  for (const id of ["land/terrain", "land/terrain/trees", "land/terrain/grass", "cart/look", "plank/look", "chimney/ps", "agentRed/look"]) assert.ok(ids.has(id), `draws ${id}`);
  assert.equal(frame().objects.find((o) => o.id === "land/terrain")?.mesh?.positions.length, 41 * 41 * 3);
  assert.ok(frame().objects.filter((o) => o.id.startsWith("maze/tiles/")).length === 2, "walls and floor batches");
  const stats = (await g.ask(N, "getStats")) as { baked: boolean; walkable: number; cells: number; links: number; obstacles: number };
  assert.equal(stats.baked, true);
  assert.ok(stats.walkable > stats.cells * 0.5 && stats.walkable < stats.cells * 0.95, `walkable ${stats.walkable} of ${stats.cells}`);
  assert.deepEqual([stats.links, stats.obstacles], [1, 1]);
  // Agents walk; none walks through a maze wall; they arrive and are sent on.
  const wall = (x: number, z: number) => MAZE[Math.floor(z + 9)]?.[Math.floor(x - 419)] === "#";
  for (let i = 0; i < 60; i++) {
    await g.run(0.25);
    for (const id of ["agentRed", "agentBlue", "agentGold"]) {
      const p = (await g.pose(id)) as { x: number; y: number; z: number };
      assert.ok(!wall(p.x, p.z), `${id} is not inside a wall at (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
    }
  }
  const status = async () => ((await g.ask({ thing: "ui", component: "ui" }, "inspect", { id: "status" })) as { element: { text: string } }).element.text;
  const arrivals = Number(/arrivals (\d+)/.exec(await status())?.[1]);
  assert.ok(arrivals >= 2, `agents arrived ${arrivals} times in 15 s`);
  // On the hills, agents stand on the ground.
  const red = (await g.pose("agentRed")) as { x: number; y: number; z: number };
  const ground = (await g.ask({ thing: "land", component: "terrain" }, "getHeight", { x: red.x, z: red.z })) as { y: number; inside: boolean };
  if (ground.inside) assert.ok(Math.abs(red.y - 0.8 - ground.y) < 0.6, `the red agent stands on the land (${red.y} vs ground ${ground.y})`);
  // A gust blows harder; a new hill changes the land and the navmesh is baked again.
  g.program.send(D, "show", { name: "gust" });
  await g.run(1);
  assert.match(await status(), /\(gust\)/);
  assert.ok(Number(/wind (\d+\.\d)/.exec(await status())?.[1]) > 2.5, await status());
  const before = ((await g.ask({ thing: "land", component: "terrain" }, "getHeight", { x: 400, z: 13 })) as { y: number }).y;
  g.program.send(D, "show", { name: "hill" });
  await g.run(1);
  const after = ((await g.ask({ thing: "land", component: "terrain" }, "getHeight", { x: 400, z: 13 })) as { y: number }).y;
  assert.ok(after > before + 2, `the hill rose from ${before} to ${after}`);
  assert.ok(((await g.ask(N, "getStats")) as { walkable: number }).walkable !== stats.walkable, "the navmesh was baked again");
  assert.deepEqual(g.errors, []);
});

test("stage E: gems answer the pointer through the raycaster; the overlay fits, fades, toggles, and drags and drops", async () => {
  const g = setup();
  const D = { thing: "director", component: "director" };
  const UI = { thing: "ui", component: "ui" };
  const inspect = async (id: string) => ((await g.ask(UI, "inspect", { id })) as { element: { text: string; checked: boolean; attrs: Record<string, string>; style: Record<string, string>; layout: { left: number; top: number; width: number; height: number } } }).element;
  const status = async () => (await inspect("status")).text;
  g.program.send(D, "show", { name: "ui" });
  await g.run(1);
  // The overlay faded in, takes input, and grew to hold its content; the banner keeps 16:5; the tip fits its text.
  assert.deepEqual(await g.ask({ thing: "hud", component: "group" }, "getState"), { alpha: 1, interactable: true, blocksRaycasts: true, fading: false });
  assert.equal((await inspect("hud")).attrs.inert, undefined);
  assert.equal((await inspect("hud")).style["border-radius"], "12px");
  assert.ok((await inspect("hud")).layout.height >= 228, `hud height ${(await inspect("hud")).layout.height}`);
  assert.equal((await inspect("banner")).layout.height, Math.round(260 / (16 / 5)));
  const tipWidth = (await inspect("tip")).layout.width;
  assert.ok(tipWidth > 100, `tip width ${tipWidth}`);
  // Pointing at the green gem lights it; clicking recolors it (the physics raycaster casts through the camera).
  const view = (await g.ask(UI, "get", { id: "view" })) as { bounds: { width: number; height: number } };
  const { width, height } = view.bounds;
  const toView = (p: [number, number, number]) => {
    const pos = [502, 4, 12];
    const f = [0, -2.8, -12].map((v) => v / Math.hypot(0, 2.8, 12)) as [number, number, number];
    const r: [number, number, number] = [1, 0, 0];
    const u: [number, number, number] = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const d = p.map((v, i) => v - (pos[i] as number));
    const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * (b[i] as number), 0);
    const half = Math.tan((45 * Math.PI) / 360);
    const z = dot(d, f);
    return { x: ((dot(d, r) / (z * half * (width / height)) + 1) / 2) * width, y: ((1 - dot(d, u) / (z * half)) / 2) * height };
  };
  const green = toView([500, 1.4, 0]);
  await g.ask(UI, "dispatch", { id: "view", event: "pointermove", ...green });
  await g.run(0.1);
  assert.match(await status(), /pointer over gemGreen/);
  let look = (g.drawn.at(-1) as Frame).objects.find((o) => o.id === "gemGreen/look") as unknown as { size: number[]; color: string };
  assert.ok(Math.abs((look.size[0] as number) - 1.6 * 1.15) < 1e-6, "the gem under the pointer grows");
  await g.ask(UI, "dispatch", { id: "view", event: "pointerdown", ...green });
  await g.ask(UI, "dispatch", { id: "view", event: "click", ...green });
  await g.run(0.1);
  look = (g.drawn.at(-1) as Frame).objects.find((o) => o.id === "gemGreen/look") as unknown as { size: number[]; color: string };
  assert.equal(look.color, "#3498db");
  assert.match(await status(), /clicks 1 /);
  await g.ask(UI, "dispatch", { id: "view", event: "pointermove", x: 5, y: 5 });
  assert.match(await status(), /pointer over nothing/);
  // The quality toggles act as one choice.
  await g.ask(UI, "dispatch", { id: "qHigh", event: "change", checked: true });
  assert.deepEqual([(await inspect("qLow")).checked, (await inspect("qMid")).checked, (await inspect("qHigh")).checked], [false, false, true]);
  assert.match(await status(), /quality high/);
  // Drag the card onto the bin: it follows the pointer, then lands in the bin.
  await g.ask(UI, "dispatch", { id: "card", event: "pointerdown", x: 10, y: 10 });
  await g.ask(UI, "dispatch", { id: "@root", event: "pointerdown", x: 40, y: 220 });
  await g.ask(UI, "dispatch", { id: "@root", event: "pointermove", x: 80, y: 222 });
  assert.deepEqual([(await inspect("card")).layout.left, (await inspect("card")).layout.top], [12 + 40, 160 + 2]);
  assert.equal((await inspect("card")).style["pointer-events"], "none");
  await g.ask(UI, "dispatch", { id: "@root", event: "pointermove", x: 200, y: 225 });
  await g.ask(UI, "dispatch", { id: "bin", event: "pointerup", x: 20, y: 20 });
  await g.ask(UI, "dispatch", { id: "@root", event: "pointerup", x: 200, y: 225 });
  assert.deepEqual([(await inspect("card")).layout.left, (await inspect("card")).layout.top], [160, 160]);
  assert.equal((await inspect("card")).style["pointer-events"], undefined);
  assert.match((await inspect("tip")).text, /card dropped on bin/);
  // Leaving the scene fades the overlay out and lets clicks through.
  g.program.send(D, "show", { name: "physics2d" });
  await g.run(1);
  assert.equal((await inspect("hud")).attrs.inert, "");
  assert.equal((await inspect("hud")).style.filter, "opacity(0)");
  assert.deepEqual(g.errors, []);
});

test("stage F: the train rides the spline, rigs take turns with the camera, and the timeline plays the show", async () => {
  const g = setup();
  const D = { thing: "director", component: "director" };
  const status = async () => ((await g.ask({ thing: "ui", component: "ui" }, "inspect", { id: "status" })) as { element: { text: string } }).element.text;
  const frame = () => g.drawn.at(-1) as Frame;
  // Rigs leave the camera alone outside their scene.
  await g.run(0.5);
  assert.equal(frame().camera.position[0], 0);
  g.program.send(D, "show", { name: "direction" });
  await g.run(1);
  const ids = new Set(frame().objects.map((o) => o.id));
  for (const id of ["track/line", "train/look", "spot/look", "stageF/look"]) assert.ok(ids.has(id), `draws ${id}`);
  assert.ok(!ids.has("sign/look"), "the sign waits for the show");
  assert.ok((frame().objects.find((o) => o.id === "track/line")?.points?.length ?? 0) > 50, "the track is drawn through the spline");
  // The orbit rig circles the stage at its distance.
  const cam = frame().camera.position as [number, number, number];
  assert.ok(Math.abs(Math.hypot(cam[0] - 600, cam[1] - 1, cam[2]) - 20) < 0.5, `orbit distance (${cam})`);
  // The train moves along the track and stays on it.
  const a = (await g.pose("train")) as { x: number; z: number };
  await g.run(1);
  const b = (await g.pose("train")) as { x: number; y: number; z: number };
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 2, "the train moves");
  const nearest = (await g.ask({ thing: "track", component: "spline" }, "getNearest", { position: [b.x, b.y, b.z] })) as { distance: number };
  assert.ok(nearest.distance < 0.1, `on the track (${nearest.distance})`);
  // Ride: the camera follows behind the train.
  g.program.send(D, "show", { name: "ride" });
  await g.run(1.5);
  const t = (await g.pose("train")) as { x: number; y: number; z: number; ry: number };
  const behind = frame().camera.position as [number, number, number];
  assert.ok(Math.hypot(behind[0] - t.x, behind[2] - t.z) < 8, `rides near the train (${behind} vs ${t.x}, ${t.z})`);
  assert.match(await status(), /camera ride/);
  // The show: the sign comes on, the spot moves, confetti bursts, cues reach the status bar, and it ends.
  g.program.send(D, "show", { name: "show" });
  await g.run(1.2);
  assert.ok(frame().objects.some((o) => o.id === "sign/look"), "the sign is on");
  assert.ok((frame().objects.find((o) => o.id === "confetti/ps")?.instances?.length ?? 0) > 20, "confetti");
  assert.ok(((await g.pose("spot"))?.y as number) > 3, "the spot rose");
  await g.run(4);
  assert.ok(!frame().objects.some((o) => o.id === "sign/look"), "the sign is off again");
  assert.match(await status(), /show stopped · cue: ended/);
  // Leaving hands the camera back to the scenes.
  g.program.send(D, "show", { name: "physics3d" });
  await g.run(0.5);
  assert.equal(frame().camera.position[0], 100);
  assert.deepEqual(g.errors, []);
});
