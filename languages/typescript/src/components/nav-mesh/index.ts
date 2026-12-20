// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";
import type { Vec3 } from "../../interfaces/physics.js";
import type { Pose } from "../transform/index.js";

type Obstacle = { shape: "box" | "circle"; center: [number, number]; size: [number, number]; radius: number; rotation: number };
type Link = { start: Vec3; end: Vec3; bidirectional: boolean; cost: number };
type Agent = { position: Vec3; radius: number; seen: number };

/** A small binary heap of [priority, value] for A*. */
class Heap {
  #items: [number, number][] = [];
  get size(): number {
    return this.#items.length;
  }
  push(priority: number, value: number): void {
    const a = this.#items;
    a.push([priority, value]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((a[p] as [number, number])[0] <= priority) break;
      [a[i], a[p]] = [a[p] as [number, number], a[i] as [number, number]];
      i = p;
    }
  }
  pop(): number {
    const a = this.#items;
    const top = a[0] as [number, number];
    const last = a.pop() as [number, number];
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const [l, r] = [i * 2 + 1, i * 2 + 2];
        let m = i;
        if (l < a.length && (a[l] as [number, number])[0] < (a[m] as [number, number])[0]) m = l;
        if (r < a.length && (a[r] as [number, number])[0] < (a[m] as [number, number])[0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m] as [number, number], a[i] as [number, number]];
        i = m;
      }
    }
    return top[1];
  }
}

/**
 * The walkable area (Unity's NavMeshSurface with NavMesh queries): a grid over the ground, baked by asking
 * the physics world. In a 3D (xz) navmesh each cell casts a ray down onto the ground layers for its height
 * and slope, then checks the obstacle layers where an agent would stand; in a 2D (xy) navmesh only the
 * obstacle check is made. Cells too steep, blocked, or too far above their neighbours are not walkable.
 * Areas make parts cost more (mud, water); nav-obstacles carve holes while they stand; nav-links join
 * places the grid does not (jumps, ladders). findPath answers an A* path, straightened where it can be.
 * Agents report where they are to learn about agents near them (for avoidance) and the ground height.
 *
 * @tags navigation, unity
 */
export class NavMesh extends Component {
  /** The plane agents walk in: "xz" (3D, y is up) or "xy" (2D). */
  plane: "xz" | "xy" = "xz";
  /** Width and depth of the grid (x and z, or x and y), centered on the Thing. */
  size: [number, number] = [40, 40];
  cellSize = 0.5;
  agentRadius = 0.4;
  agentHeight = 1.8;
  /** Highest step an agent climbs, and the steepest slope it walks (degrees). */
  stepHeight = 0.4;
  maxSlope = 40;
  /** How high above the Thing to start looking for ground (xz). */
  ceiling = 20;
  /** Ground the agents walk on (empty: any layer) and what blocks them. */
  groundLayers: string[] = [];
  obstacleLayers: string[] = ["obstacle"];
  /** Areas that cost more to cross (1 = normal): rectangles from min to max in plane coordinates. */
  areas: { name: string; min: [number, number]; max: [number, number]; cost: number }[] = [];
  /** Bake once the scene has settled (a few frames after start). */
  autoBake = true;
  /** Told onBaked({ walkable, cells }) when a bake finishes. */
  listeners: Address[] = [];
  world: Address = { thing: "physics", component: "world" };
  transform: Address = { component: "transform" };

  #center: Vec3 = [0, 0, 0];
  #cols = 0;
  #rows = 0;
  #walk: Uint8Array = new Uint8Array(0);
  #height: Float32Array = new Float32Array(0);
  #blocked: Uint8Array = new Uint8Array(0);
  #pending = 0;
  #baked = false;
  #frames = 0;
  #dirty = true;
  #obstacles = new Map<string, Obstacle>();
  #links = new Map<string, Link>();
  #agents = new Map<string, Agent>();
  #now = 0;

  start(): void {
    this.send(this.transform, "getPose", { reply: this.replyTo("onPose") });
  }

  update(dt: number): void {
    this.#now += dt;
    this.#frames += 1;
    if (this.autoBake && this.#frames === 3) this.bake();
    for (const [id, a] of this.#agents) if (this.#now - a.seen > 1) this.#agents.delete(id);
  }

  /** From the transform: the grid's center. */
  onPose({ x, y, z }: Pose): void {
    this.#center = [x, y, z];
  }

  /** Bake the walkable grid from the physics world (again, after the scene changed). */
  bake(): void {
    this.#cols = Math.max(1, Math.ceil(this.size[0] / this.cellSize));
    this.#rows = Math.max(1, Math.ceil(this.size[1] / this.cellSize));
    const n = this.#cols * this.#rows;
    const walk = new Uint8Array(n);
    const height = new Float32Array(n);
    this.#pending = n;
    this.#baking = { walk, height, answers: new Uint8Array(n), hit: new Uint8Array(n) };
    for (let i = 0; i < n; i++) {
      const [a, b] = this.#cellCenter(i);
      if (this.plane === "xy") {
        height[i] = this.#center[2];
        this.send(this.world, "overlap", { center: [a, b, this.#center[2]], radius: this.agentRadius, layers: this.obstacleLayers, reply: this.replyTo("onClear", [i, 1]) });
      } else this.send(this.world, "raycast", { origin: [a, this.#center[1] + this.ceiling, b], direction: [0, -1, 0], maxDistance: this.ceiling * 2, layers: this.groundLayers, reply: this.replyTo("onGround", i) });
    }
  }

  #baking: { walk: Uint8Array; height: Float32Array; answers: Uint8Array; hit: Uint8Array } | null = null;

  /** From the world: the ground under a cell (bake). */
  onGround({ hit, point, normal, context }: { hit: boolean; point?: Vec3; normal?: Vec3; context: number }): void {
    const bake = this.#baking;
    if (!bake) return;
    const i = context;
    if (!hit || !point || !normal || normal[1] < Math.cos((this.maxSlope * Math.PI) / 180)) return this.#cellDone();
    bake.height[i] = point[1];
    const [a, b] = this.#cellCenter(i);
    // Two probes where the agent's body would be: above its step height, and at its head.
    const low = point[1] + this.stepHeight + this.agentRadius;
    const high = Math.max(low, point[1] + this.agentHeight - this.agentRadius);
    this.send(this.world, "overlap", { center: [a, low, b], radius: this.agentRadius, layers: this.obstacleLayers, reply: this.replyTo("onClear", [i, 2]) });
    this.send(this.world, "overlap", { center: [a, high, b], radius: this.agentRadius, layers: this.obstacleLayers, reply: this.replyTo("onClear", [i, 2]) });
  }

  /** From the world: whether a probe found an obstacle (bake). */
  onClear({ things, context }: { things: string[]; context: [number, number] }): void {
    const bake = this.#baking;
    if (!bake) return;
    const [i, probes] = context;
    bake.answers[i] = (bake.answers[i] as number) + 1;
    if (things.length > 0) bake.hit[i] = 1;
    if (bake.answers[i] !== probes) return;
    bake.walk[i] = bake.hit[i] ? 0 : 1;
    this.#cellDone();
  }

  #cellDone(): void {
    this.#pending -= 1;
    if (this.#pending > 0 || !this.#baking) return;
    const { walk, height } = this.#baking;
    this.#baking = null;
    this.#walk = walk;
    this.#height = height;
    this.#baked = true;
    this.#dirty = true;
    const walkable = walk.reduce((s, v) => s + v, 0);
    for (const l of this.listeners) this.send(l, "onBaked", { walkable, cells: walk.length });
  }

  /** Add or move a carving obstacle (from nav-obstacle). */
  setObstacle({ id, obstacle }: { id: string; obstacle: Obstacle }): void {
    this.#obstacles.set(id, obstacle);
    this.#dirty = true;
  }
  removeObstacle({ id }: { id: string }): void {
    if (this.#obstacles.delete(id)) this.#dirty = true;
  }

  /** Add or move an off-mesh link (from nav-link). */
  setLink({ id, link }: { id: string; link: Link }): void {
    this.#links.set(id, link);
  }
  removeLink({ id }: { id: string }): void {
    this.#links.delete(id);
  }

  /**
   * An agent says where it is; answers the agents near it (for avoidance) and the ground height there.
   * @replies neighbors: { id: string; position: Vec3; radius: number }[] - Agents within 4 units.
   * @replies ground: number - Ground height at the agent (3D), or null off the navmesh.
   * @replies plane: string - "xz" or "xy".
   */
  reportAgent({ id, position, radius = 0.4, reply }: { id: string; position: Vec3; radius?: number; reply?: Reply }): void {
    this.#agents.set(id, { position, radius, seen: this.#now });
    if (!reply) return;
    const [pa, pb] = this.#planar(position);
    const neighbors = [...this.#agents.entries()]
      .filter(([other, a]) => other !== id && Math.hypot(this.#planar(a.position)[0] - pa, this.#planar(a.position)[1] - pb) < 4)
      .map(([other, a]) => ({ id: other, position: a.position, radius: a.radius }));
    this.reply(reply, { neighbors, ground: this.#groundAt(pa, pb), plane: this.plane });
  }

  /** Forget an agent (when it is destroyed). */
  removeAgent({ id }: { id: string }): void {
    this.#agents.delete(id);
  }

  /**
   * A path from one point to another (NavMesh.CalculatePath). When the target cannot be reached, the path
   * ends at the reachable cell nearest to it (partial).
   * @replies found: boolean - A path exists (possibly partial).
   * @replies partial: boolean - It stops short of the target.
   * @replies path: Vec3[] - Corners from start to end, with ground heights.
   * @replies distance: number - Its length.
   * @replies plane: string - "xz" or "xy".
   */
  findPath({ from, to, reply }: { from: Vec3; to: Vec3; reply?: Reply }): void {
    if (!this.#baked) return this.reply(reply, { found: false, partial: false, path: [], distance: 0, error: "the navmesh is not baked yet" });
    this.#refresh();
    const start = this.#nearestWalkable(this.#cellOf(from), 6);
    const goalCell = this.#cellOf(to);
    if (start < 0) return this.reply(reply, { found: false, partial: false, path: [], distance: 0 });
    const result = this.#astar(start, goalCell);
    if (!result) return this.reply(reply, { found: false, partial: false, path: [], distance: 0 });
    const partial = result.reached !== goalCell || !this.#free(goalCell);
    const end = partial ? this.#point(result.reached) : this.#withGround(to);
    const path = this.#straighten([this.#withGround(from), ...result.cells.slice(1, -1).map((c) => (typeof c === "number" ? this.#point(c) : c)), end]);
    let distance = 0;
    for (let i = 1; i < path.length; i++) distance += Math.hypot(...((path[i] as Vec3).map((v, k) => v - ((path[i - 1] as Vec3)[k] as number)) as Vec3));
    this.reply(reply, { found: true, partial, path, distance, plane: this.plane });
  }

  /**
   * The nearest walkable point to a position (NavMesh.SamplePosition).
   * @replies hit: boolean - One was found within maxDistance.
   * @replies position: Vec3 - The point.
   */
  samplePosition({ position, maxDistance = 2, reply }: { position: Vec3; maxDistance?: number; reply?: Reply }): void {
    this.#refresh();
    const cell = this.#nearestWalkable(this.#cellOf(position), Math.ceil(maxDistance / this.cellSize));
    this.reply(reply, cell >= 0 && this.#baked ? { hit: true, position: this.#point(cell) } : { hit: false });
  }

  /**
   * Whether a straight walk from one point to another stays on the navmesh (NavMesh.Raycast).
   * @replies hit: boolean - Something is in the way.
   * @replies position: Vec3 - Where the walk stops.
   */
  raycast({ from, to, reply }: { from: Vec3; to: Vec3; reply?: Reply }): void {
    this.#refresh();
    const [a0, b0] = this.#planar(from);
    const [a1, b1] = this.#planar(to);
    const steps = Math.max(1, Math.ceil(Math.hypot(a1 - a0, b1 - b0) / (this.cellSize / 3)));
    let last = this.#withGround(from);
    for (let s = 0; s <= steps; s++) {
      const k = s / steps;
      const p = this.#fromPlanar(a0 + (a1 - a0) * k, b0 + (b1 - b0) * k);
      if (!this.#free(this.#cellOf(p))) return this.reply(reply, { hit: true, position: last });
      last = this.#withGround(p);
    }
    this.reply(reply, { hit: false, position: last });
  }

  /**
   * Answer the navmesh's state.
   * @replies baked: boolean - Baked at least once.
   * @replies cells: number - Grid cells.
   * @replies walkable: number - Walkable cells now (obstacles carved out).
   * @replies obstacles: number - Carving obstacles.
   * @replies links: number - Off-mesh links.
   * @replies agents: number - Agents that reported in the last second.
   */
  getStats({ reply }: { reply?: Reply }): void {
    this.#refresh();
    let walkable = 0;
    for (let i = 0; i < this.#walk.length; i++) if (this.#free(i)) walkable += 1;
    this.reply(reply, { baked: this.#baked, cells: this.#walk.length, walkable, obstacles: this.#obstacles.size, links: this.#links.size, agents: this.#agents.size });
  }

  // ----- grid -----

  #planar(p: Vec3): [number, number] {
    return this.plane === "xz" ? [p[0], p[2]] : [p[0], p[1]];
  }
  #fromPlanar(a: number, b: number, h?: number): Vec3 {
    return this.plane === "xz" ? [a, h ?? this.#center[1], b] : [a, b, h ?? this.#center[2]];
  }
  #origin(): [number, number] {
    const [a, b] = this.#planar(this.#center);
    return [a - this.size[0] / 2, b - this.size[1] / 2];
  }
  #cellCenter(i: number): [number, number] {
    const [a0, b0] = this.#origin();
    return [a0 + ((i % this.#cols) + 0.5) * this.cellSize, b0 + (Math.floor(i / this.#cols) + 0.5) * this.cellSize];
  }
  #cellOf(p: Vec3): number {
    const [a, b] = this.#planar(p);
    const [a0, b0] = this.#origin();
    const c = Math.floor((a - a0) / this.cellSize);
    const r = Math.floor((b - b0) / this.cellSize);
    return c < 0 || r < 0 || c >= this.#cols || r >= this.#rows ? -1 : r * this.#cols + c;
  }
  #point(i: number): Vec3 {
    const [a, b] = this.#cellCenter(i);
    return this.#fromPlanar(a, b, this.#height[i]);
  }
  #withGround(p: Vec3): Vec3 {
    const [a, b] = this.#planar(p);
    const g = this.#groundAt(a, b);
    return g === null ? [...p] : this.#fromPlanar(a, b, g);
  }
  /** Ground height at a plane point, bilinear between walkable cell centers (3D), or null off the grid. */
  #groundAt(a: number, b: number): number | null {
    if (!this.#baked) return null;
    if (this.plane === "xy") return this.#center[2];
    const [a0, b0] = this.#origin();
    const u = (a - a0) / this.cellSize - 0.5;
    const v = (b - b0) / this.cellSize - 0.5;
    const c = Math.floor(u);
    const r = Math.floor(v);
    let sum = 0;
    let weight = 0;
    for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const cc = Math.min(this.#cols - 1, Math.max(0, c + dc));
      const rr = Math.min(this.#rows - 1, Math.max(0, r + dr));
      const i = rr * this.#cols + cc;
      if (!this.#walk[i]) continue;
      const w = (dc ? u - c : 1 - (u - c)) * (dr ? v - r : 1 - (v - r));
      sum += (this.#height[i] as number) * w;
      weight += w;
    }
    return weight > 1e-6 ? sum / weight : null;
  }
  #free(i: number): boolean {
    return i >= 0 && this.#walk[i] === 1 && this.#blocked[i] !== 1;
  }
  #cost(i: number): number {
    const [a, b] = this.#cellCenter(i);
    let cost = 1;
    for (const area of this.areas) if (a >= area.min[0] && a <= area.max[0] && b >= area.min[1] && b <= area.max[1]) cost = Math.max(cost, area.cost);
    return cost;
  }

  /** Carve the obstacles (inflated by the agent radius) into the blocked mask. */
  #refresh(): void {
    if (!this.#dirty) return;
    this.#dirty = false;
    const blocked = new Uint8Array(this.#walk.length);
    for (const o of this.#obstacles.values()) {
      for (let i = 0; i < blocked.length; i++) {
        const [a, b] = this.#cellCenter(i);
        const [dx, dy] = [a - o.center[0], b - o.center[1]];
        if (o.shape === "circle") {
          if (Math.hypot(dx, dy) < o.radius + this.agentRadius) blocked[i] = 1;
          continue;
        }
        const [c, s] = [Math.cos(-o.rotation), Math.sin(-o.rotation)];
        const [lx, ly] = [dx * c - dy * s, dx * s + dy * c];
        if (Math.abs(lx) < o.size[0] / 2 + this.agentRadius && Math.abs(ly) < o.size[1] / 2 + this.agentRadius) blocked[i] = 1;
      }
    }
    this.#blocked = blocked;
  }

  #nearestWalkable(cell: number, reach: number): number {
    if (cell >= 0 && this.#free(cell)) return cell;
    if (cell < 0) return -1;
    const [c0, r0] = [cell % this.#cols, Math.floor(cell / this.#cols)];
    let best = -1;
    let bestD = Infinity;
    for (let dr = -reach; dr <= reach; dr++) {
      for (let dc = -reach; dc <= reach; dc++) {
        const [c, r] = [c0 + dc, r0 + dr];
        if (c < 0 || r < 0 || c >= this.#cols || r >= this.#rows) continue;
        const i = r * this.#cols + c;
        const d = dc * dc + dr * dr;
        if (d < bestD && this.#free(i)) [best, bestD] = [i, d];
      }
    }
    return best;
  }

  #climbable(i: number, j: number): boolean {
    if (this.plane === "xy") return true;
    const maxClimb = this.stepHeight + this.cellSize * Math.tan((this.maxSlope * Math.PI) / 180) * 1.5;
    return Math.abs((this.#height[i] as number) - (this.#height[j] as number)) <= maxClimb;
  }

  /** A* over the grid and the links; reaches the goal, or the explored cell nearest to it. */
  #astar(start: number, goal: number): { cells: (number | Vec3)[]; reached: number } | null {
    const n = this.#walk.length;
    const g = new Float64Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const viaLink = new Map<number, Vec3[]>();
    const [gc, gr] = goal >= 0 ? [goal % this.#cols, Math.floor(goal / this.#cols)] : [0, 0];
    const h = (i: number) => {
      if (goal < 0) return 0;
      const [dc, dr] = [Math.abs((i % this.#cols) - gc), Math.abs(Math.floor(i / this.#cols) - gr)];
      return (Math.max(dc, dr) + (Math.SQRT2 - 1) * Math.min(dc, dr)) * this.cellSize;
    };
    const links = [...this.#links.values()].flatMap((l) => {
      const out = [{ from: this.#cellOf(l.start), to: this.#cellOf(l.end), points: [l.start, l.end], cost: l.cost }];
      if (l.bidirectional) out.push({ from: this.#cellOf(l.end), to: this.#cellOf(l.start), points: [l.end, l.start], cost: l.cost });
      return out.filter((x) => x.from >= 0 && x.to >= 0);
    });
    const open = new Heap();
    g[start] = 0;
    open.push(h(start), start);
    let nearest = start;
    let nearestH = h(start);
    const closed = new Uint8Array(n);
    while (open.size > 0) {
      const i = open.pop();
      if (closed[i]) continue;
      closed[i] = 1;
      const hi = h(i);
      if (hi < nearestH) [nearest, nearestH] = [i, hi];
      if (i === goal) break;
      const [c, r] = [i % this.#cols, Math.floor(i / this.#cols)];
      const step = (j: number, d: number, points?: Vec3[]) => {
        if (closed[j] || !this.#free(j)) return;
        const cost = (g[i] as number) + d * this.#cost(j);
        if (cost >= (g[j] as number)) return;
        g[j] = cost;
        came[j] = i;
        if (points) viaLink.set(j, points);
        else viaLink.delete(j);
        open.push(cost + h(j), j);
      };
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const [cc, rr] = [c + dc, r + dr];
        if (cc < 0 || rr < 0 || cc >= this.#cols || rr >= this.#rows) continue;
        const j = rr * this.#cols + cc;
        // No cutting corners: a diagonal needs both sides free.
        if (dc && dr && (!this.#free(r * this.#cols + cc) || !this.#free(rr * this.#cols + c))) continue;
        if (!this.#climbable(i, j)) continue;
        step(j, (dc && dr ? Math.SQRT2 : 1) * this.cellSize);
      }
      for (const l of links) if (l.from === i) step(l.to, Math.hypot(...((l.points[1] as Vec3).map((v, k) => v - ((l.points[0] as Vec3)[k] as number)) as Vec3)) * l.cost, l.points);
    }
    const reached = closed[goal] ? goal : nearest;
    const cells: (number | Vec3)[] = [];
    for (let i = reached; i >= 0; i = came[i] as number) {
      const link = viaLink.get(i);
      if (link) cells.push(i, link[1] as Vec3, link[0] as Vec3);
      else cells.push(i);
      if (i === start) break;
    }
    return { cells: cells.reverse(), reached };
  }

  /** Drop corners a straight walk can skip (string pulling), never across a link. */
  #straighten(points: Vec3[]): Vec3[] {
    if (points.length <= 2) return points;
    const out: Vec3[] = [points[0] as Vec3];
    let anchor = 0;
    for (let i = 2; i < points.length; i++) {
      if (!this.#walkable(points[anchor] as Vec3, points[i] as Vec3)) {
        out.push(points[i - 1] as Vec3);
        anchor = i - 1;
      }
    }
    out.push(points[points.length - 1] as Vec3);
    return out;
  }

  #walkable(from: Vec3, to: Vec3): boolean {
    const [a0, b0] = this.#planar(from);
    const [a1, b1] = this.#planar(to);
    const dist = Math.hypot(a1 - a0, b1 - b0);
    // Long jumps between far apart points (links) are never merged.
    const steps = Math.max(1, Math.ceil(dist / (this.cellSize / 3)));
    let prev = this.#cellOf(from);
    const startCost = prev >= 0 ? this.#cost(prev) : 1;
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      const cell = this.#cellOf(this.#fromPlanar(a0 + (a1 - a0) * k, b0 + (b1 - b0) * k));
      if (!this.#free(cell) || this.#cost(cell) > startCost || (prev >= 0 && cell !== prev && !this.#climbable(prev, cell))) return false;
      prev = cell;
    }
    return true;
  }
}

export default NavMesh;
