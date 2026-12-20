// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { SceneInstance, SceneShape, Vec3 } from "../../interfaces/renderer.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { mixColor } from "../animation/index.js";
import { assetUrls } from "../asset-library/index.js";
import type { Pose } from "../transform/index.js";

type Particle = { p: Vec3; v: Vec3; age: number; life: number; size: number; spin: number; angle: number };

/** Rotate a vector by Euler XYZ angles (radians). */
function rotate(v: Vec3, [rx, ry, rz]: Vec3): Vec3 {
  let [x, y, z] = v;
  [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
  [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
  [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
  return [x, y, z];
}

/**
 * Emits, moves, and draws many small particles (Unity's ParticleSystem): emission rate and bursts, the
 * emitter shape (cone, sphere, hemisphere, box, circle) pointing along the Thing's +y, start lifetime /
 * speed / size with randomness, gravity, damping, size and color over lifetime, spin, a floor to bounce
 * on, and world or local simulation. All particles go to the renderer as one instanced object, so even
 * thousands draw in one call. Deterministic for a given seed.
 *
 * @tags rendering, effects, unity
 */
export class ParticleSystem extends Component {
  playOnAwake = true;
  looping = true;
  /** Seconds one cycle lasts (bursts repeat each cycle when looping). */
  duration = 5;
  maxParticles = 500;
  /** Particles per second (Emission.rateOverTime) and bursts at times in the cycle. */
  emissionRate = 20;
  bursts: { time: number; count: number }[] = [];
  /** Seconds a particle lives, its speed, and size; randomness (0–1) spreads each by that fraction. */
  startLifetime = 2;
  startSpeed = 3;
  startSize = 0.2;
  randomness = 0.3;
  /** Size and color at the end of a particle's life (Size / Color over Lifetime). */
  endSize = 0.2;
  startColor = "#ffffff";
  endColor = "#ffffff";
  /** Degrees per second of spin (Rotation over Lifetime). */
  spin = 0;
  /** Multiplier of gravity (9.81 down along −y), and slowing (Limit Velocity: dampen). */
  gravityModifier = 0;
  damping = 0;
  /** Emitter shape and size: the cone's angle in degrees and the radius (or box size). */
  shape: "cone" | "sphere" | "hemisphere" | "box" | "circle" = "cone";
  angle = 25;
  radius = 0.1;
  boxSize: Vec3 = [1, 1, 1];
  /** "world": particles stay where they were emitted when the emitter moves; "local": they move with it. */
  simulationSpace: "world" | "local" = "world";
  /** Bounce on a horizontal floor at this height (Collision: planes); null means no floor. */
  floorY: number | null = null;
  bounce = 0.4;
  /** How each particle looks: a shape, or a textured billboard ("plane" + texture). */
  particleShape: SceneShape = "sphere";
  /** The particle image: a URL, a data: URL, or an "asset:<id>" reference resolved through assets. */
  texture = "";
  opacity = 1;
  unlit = true;
  seed = 1;
  /** Sent when a non-looping system has finished and every particle is gone: { sender }. */
  onStopped: Handler | null = null;
  /** Wind zones that push the particles (External Forces module), and how much. */
  windZones: Address[] = [];
  windMultiplier = 1;
  renderer: Address = { thing: "screen", component: "renderer" };
  transform: Address = { component: "transform" };
  /** The asset library that resolves "asset:<id>" textures. */
  assets: Address | null = { thing: "assets", component: "assets" };

  readonly #assets = assetUrls((to, action, payload) => this.send(to, action, payload), () => this.assets, (action) => this.replyTo(action));
  #particles: Particle[] = [];
  #playing = false;
  #paused = false;
  #time = 0;
  #carry = 0;
  #winds = new Map<number, Vec3>();
  #pending = 0;
  #random = 1;
  #lastPose: Pose | null = null;
  #stoppedSent = false;

  start(): void {
    this.#random = this.seed;
    if (this.playOnAwake) this.play();
  }

  update(dt: number): void {
    this.#pending += dt;
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
    for (const [i, zone] of this.windZones.entries()) this.send(zone, "getWind", { ...(this.#lastPose ? { position: [this.#lastPose.x, this.#lastPose.y, this.#lastPose.z] } : {}), reply: this.replyTo("onWind", i) });
  }

  /** From a wind zone: its push here (applied as acceleration). */
  onWind({ force, context }: { force?: Vec3; context?: number }): void {
    if (!force) return;
    this.#winds.set(context ?? 0, force);
  }

  play(): void {
    this.#playing = true;
    this.#paused = false;
    this.#stoppedSent = false;
  }

  pause(): void {
    this.#paused = true;
  }

  /** Stop emitting; with clear, remove the particles now too. */
  stop({ clear = false }: { clear?: boolean } = {}): void {
    this.#playing = false;
    this.#time = 0;
    if (clear) this.#particles = [];
  }

  clear(): void {
    this.#particles = [];
  }

  /** Emit some particles now (Emit). */
  emit({ count }: { count: number }): void {
    if (this.#lastPose) for (let i = 0; i < count; i++) this.#spawn(this.#lastPose);
  }

  setRate({ emissionRate }: { emissionRate: number }): void {
    this.emissionRate = emissionRate;
  }

  /**
   * Answer the state.
   * @replies count: number - Living particles (particleCount).
   * @replies playing: boolean - Emitting (isPlaying).
   * @replies time: number - Seconds into the cycle.
   */
  getState({ reply }: { reply?: Reply }): void {
    this.reply(reply, { count: this.#particles.length, playing: this.#playing, time: this.#time });
  }

  /** From the transform: simulate the time since the last update, then draw. */
  /** From the asset library: the URL behind an "asset:<id>" texture (used from the next frame). */
  onAsset(answer: { urls?: Record<string, string> }): void {
    this.#assets.answer(answer);
  }

  onPose(pose: Pose): void {
    const dt = this.#pending;
    this.#pending = 0;
    this.#lastPose = pose;
    if (!this.#paused) this.#simulate(pose, dt);
    this.#draw(pose);
  }

  #rand(): number {
    this.#random = (this.#random * 16807) % 2147483647;
    return (this.#random - 1) / 2147483646;
  }

  #spread(value: number): number {
    return value * (1 + (this.#rand() * 2 - 1) * this.randomness);
  }

  #spawn(pose: Pose): void {
    if (this.#particles.length >= this.maxParticles) return;
    const r = () => this.#rand() * 2 - 1;
    let dir: Vec3;
    let at: Vec3 = [0, 0, 0];
    switch (this.shape) {
      case "cone": {
        const a = (this.angle * Math.PI) / 180;
        const theta = this.#rand() * Math.PI * 2;
        const tilt = Math.sqrt(this.#rand()) * a;
        dir = [Math.sin(tilt) * Math.cos(theta), Math.cos(tilt), Math.sin(tilt) * Math.sin(theta)];
        at = [dir[0] * this.radius, 0, dir[2] * this.radius];
        break;
      }
      case "sphere":
      case "hemisphere": {
        const u = this.#rand() * 2 - 1;
        const theta = this.#rand() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        dir = [s * Math.cos(theta), this.shape === "hemisphere" ? Math.abs(u) : u, s * Math.sin(theta)];
        at = [dir[0] * this.radius, dir[1] * this.radius, dir[2] * this.radius];
        break;
      }
      case "box":
        dir = [0, 1, 0];
        at = [(r() * this.boxSize[0]) / 2, (r() * this.boxSize[1]) / 2, (r() * this.boxSize[2]) / 2];
        break;
      default: {
        const theta = this.#rand() * Math.PI * 2;
        dir = [Math.cos(theta), Math.sin(theta), 0];
        at = [dir[0] * this.radius, dir[1] * this.radius, 0];
      }
    }
    const rot: Vec3 = [pose.rx, pose.ry, pose.rz];
    const speed = this.#spread(this.startSpeed);
    const d = rotate(dir, rot);
    const a = rotate(at, rot);
    const origin: Vec3 = this.simulationSpace === "world" ? [pose.x, pose.y, pose.z] : [0, 0, 0];
    this.#particles.push({ p: [origin[0] + a[0], origin[1] + a[1], origin[2] + a[2]], v: [d[0] * speed, d[1] * speed, d[2] * speed], age: 0, life: Math.max(0.01, this.#spread(this.startLifetime)), size: Math.max(0, this.#spread(this.startSize) / Math.max(1e-6, this.startSize)), spin: this.spin * (1 + r() * this.randomness), angle: this.#rand() * Math.PI * 2 });
  }

  #simulate(pose: Pose, dt: number): void {
    if (dt <= 0) return;
    // Emission.
    if (this.#playing) {
      const before = this.#time;
      this.#time += dt;
      this.#carry += this.emissionRate * dt;
      while (this.#carry >= 1) {
        this.#carry -= 1;
        this.#spawn(pose);
      }
      for (const b of this.bursts) if (b.time >= before && b.time < this.#time) for (let i = 0; i < b.count; i++) this.#spawn(pose);
      if (this.#time >= this.duration) {
        if (this.looping) {
          this.#time -= this.duration;
          for (const b of this.bursts) if (b.time < this.#time) for (let i = 0; i < b.count; i++) this.#spawn(pose);
        } else this.#playing = false;
      }
    }
    // Motion.
    const g = -9.81 * this.gravityModifier;
    const wind = [...this.#winds.values()].reduce<Vec3>((s, f) => [s[0] + f[0] * this.windMultiplier, s[1] + f[1] * this.windMultiplier, s[2] + f[2] * this.windMultiplier], [0, 0, 0]);
    for (const p of this.#particles) {
      p.age += dt;
      p.v[1] += g * dt;
      p.v = [p.v[0] + wind[0] * dt, p.v[1] + wind[1] * dt, p.v[2] + wind[2] * dt];
      if (this.damping > 0) p.v = p.v.map((v) => v / (1 + this.damping * dt)) as Vec3;
      p.p = [p.p[0] + p.v[0] * dt, p.p[1] + p.v[1] * dt, p.p[2] + p.v[2] * dt];
      if (this.floorY !== null) {
        const floor = this.simulationSpace === "world" ? this.floorY : this.floorY - pose.y;
        if (p.p[1] < floor && p.v[1] < 0) {
          p.p[1] = floor;
          p.v = [p.v[0] * 0.8, -p.v[1] * this.bounce, p.v[2] * 0.8];
        }
      }
      p.angle += (p.spin * Math.PI * dt) / 180;
    }
    this.#particles = this.#particles.filter((p) => p.age < p.life);
    if (!this.#playing && this.#particles.length === 0 && !this.#stoppedSent && !this.looping) {
      this.#stoppedSent = true;
      fire((to, a, q) => this.send(to, a, q), this.onStopped, "onStopped", { sender: this.thingId });
    }
  }

  #draw(pose: Pose): void {
    const texture = this.#assets.url(this.texture);
    const base: Vec3 = this.simulationSpace === "world" ? [0, 0, 0] : [pose.x, pose.y, pose.z];
    const instances: SceneInstance[] = this.#particles.map((p) => {
      const k = p.age / p.life;
      const size = (this.startSize + (this.endSize - this.startSize) * k) * p.size;
      return { position: p.p, scale: Math.max(0, size), color: this.startColor === this.endColor ? this.startColor : mixColor(this.startColor, this.endColor, k), rotation: [0, 0, p.angle] };
    });
    this.send(this.renderer, "submit", {
      object: {
        id: `${this.thingId}/${this.componentKey}`,
        shape: this.particleShape,
        size: [1, 1, 1],
        position: base,
        color: this.startColor,
        opacity: this.opacity,
        instances,
        ...(texture ? { texture } : {}),
        ...(this.particleShape === "plane" ? { billboard: true } : {}),
        ...(this.unlit ? { unlit: true } : {}),
      },
    });
  }
}

export default ParticleSystem;
