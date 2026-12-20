// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Reply } from "../../framework/component.js";

type V3 = [number, number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/**
 * A curve through knots, in world space (Unity's SplineContainer): Catmull-Rom (with tension) or straight
 * segments, open or closed. It answers points by normalized distance along it (0 at the first knot, 1 at the
 * end), so things moving along it go at an even speed, and it can draw itself through a line-renderer.
 *
 * @tags animation, unity
 */
export class Spline extends Component {
  knots: V3[] = [];
  closed = false;
  kind: "catmullRom" | "linear" = "catmullRom";
  /** 0 is a round Catmull-Rom curve; 1 pulls it tight to straight lines. */
  tension = 0;
  /** A line-renderer that draws the curve (null: not drawn). */
  line: Address | null = null;
  /** Points per segment when drawn. */
  resolution = 12;

  /** Cumulative length at each table sample, and the (segment, u) it stands for. */
  #table: { d: number; seg: number; u: number }[] = [];
  #length = 0;

  start(): void {
    this.#rebuild();
  }

  /** Replace every knot (and optionally whether it closes). */
  setKnots({ knots, closed = this.closed }: { knots: V3[]; closed?: boolean }): void {
    this.knots = knots.map((k) => [...k] as V3);
    this.closed = closed;
    this.#rebuild();
  }

  /** Move one knot. */
  setKnot({ index, position }: { index: number; position: V3 }): void {
    if (index < 0 || index >= this.knots.length) return;
    this.knots[index] = [...position];
    this.#rebuild();
  }

  /**
   * The point at a normalized distance along the curve (EvaluatePosition / EvaluateTangent).
   * @replies position: [number, number, number] - The point.
   * @replies tangent: [number, number, number] - The unit direction of travel there.
   * @replies length: number - The curve's whole length.
   * @replies t: number - The distance asked for, wrapped (closed) or clamped (open) to 0–1.
   */
  evaluate({ t, reply }: { t: number; reply?: Reply }): void {
    this.reply(reply, this.#at(t));
  }

  /**
   * The point of the curve nearest to a position (SplineUtility.GetNearestPoint), found on the drawing table.
   * @replies t: number - Its normalized distance.
   * @replies position: [number, number, number] - The point.
   * @replies distance: number - How far the position is from it.
   */
  getNearest({ position, reply }: { position: V3; reply?: Reply }): void {
    let best = { t: 0, position: [0, 0, 0] as V3, distance: Number.POSITIVE_INFINITY };
    for (const row of this.#table) {
      const t = this.#length > 0 ? row.d / this.#length : 0;
      const p = this.#point(row.seg, row.u);
      const distance = len(sub(p, position));
      if (distance < best.distance) best = { t, position: p, distance };
    }
    this.reply(reply, best);
  }

  /** The point, tangent, and length at a normalized distance. */
  #at(t: number): { position: V3; tangent: V3; length: number; t: number } {
    const n = this.knots.length;
    if (n === 0) return { position: [0, 0, 0], tangent: [0, 0, 1], length: 0, t: 0 };
    if (n === 1) return { position: [...(this.knots[0] as V3)], tangent: [0, 0, 1], length: 0, t: 0 };
    const k = this.closed ? ((t % 1) + 1) % 1 : Math.max(0, Math.min(1, t));
    const d = k * this.#length;
    const table = this.#table;
    let i = 1;
    while (i < table.length - 1 && (table[i] as { d: number }).d < d) i++;
    const a = table[i - 1] as { d: number; seg: number; u: number };
    const b = table[i] as { d: number; seg: number; u: number };
    const f = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
    // Across a segment boundary, a is the end of the previous segment, which is u = 0 of b's.
    const seg = b.seg;
    const u = b.seg === a.seg ? a.u + (b.u - a.u) * f : b.u * f;
    const tangent = this.#derivative(seg, u);
    const l = len(tangent) || 1;
    return { position: this.#point(seg, u), tangent: [tangent[0] / l, tangent[1] / l, tangent[2] / l], length: this.#length, t: k };
  }

  #segments(): number {
    const n = this.knots.length;
    return n < 2 ? 0 : this.closed ? n : n - 1;
  }

  /** The four control points of a segment (ends extended by mirroring on open curves). */
  #controls(seg: number): [V3, V3, V3, V3] {
    const n = this.knots.length;
    const k = (i: number): V3 => {
      if (this.closed) return this.knots[((i % n) + n) % n] as V3;
      if (i < 0) return sub(this.knots[0] as V3, sub(this.knots[1] as V3, this.knots[0] as V3));
      if (i >= n) {
        const last = this.knots[n - 1] as V3;
        return sub(last, sub(this.knots[n - 2] as V3, last));
      }
      return this.knots[i] as V3;
    };
    return [k(seg - 1), k(seg), k(seg + 1), k(seg + 2)];
  }

  #point(seg: number, u: number): V3 {
    const [p0, p1, p2, p3] = this.#controls(seg);
    if (this.kind === "linear") return [0, 1, 2].map((i) => (p1[i] as number) + ((p2[i] as number) - (p1[i] as number)) * u) as V3;
    const s = (1 - this.tension) / 2;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
    const h10 = u ** 3 - 2 * u ** 2 + u;
    const h01 = -2 * u ** 3 + 3 * u ** 2;
    const h11 = u ** 3 - u ** 2;
    return [0, 1, 2].map((i) => {
      const m1 = s * ((p2[i] as number) - (p0[i] as number));
      const m2 = s * ((p3[i] as number) - (p1[i] as number));
      return h00 * (p1[i] as number) + h10 * m1 + h01 * (p2[i] as number) + h11 * m2;
    }) as V3;
  }

  #derivative(seg: number, u: number): V3 {
    const e = 1e-4;
    const a = this.#point(seg, Math.max(0, u - e));
    const b = this.#point(seg, Math.min(1, u + e));
    const d = sub(b, a);
    return len(d) > 0 ? d : sub(this.#controls(seg)[2], this.#controls(seg)[1]);
  }

  #rebuild(): void {
    const steps = 32;
    this.#table = [];
    let total = 0;
    let prev: V3 | null = null;
    for (let seg = 0; seg < this.#segments(); seg++) {
      for (let j = seg === 0 ? 0 : 1; j <= steps; j++) {
        const u = j / steps;
        const p = this.#point(seg, u);
        if (prev) total += len(sub(p, prev));
        prev = p;
        this.#table.push({ d: total, seg, u });
      }
    }
    this.#length = total;
    if (this.line) {
      const res = Math.max(1, Math.round(this.resolution));
      const points: V3[] = [];
      for (let seg = 0; seg < this.#segments(); seg++) for (let j = seg === 0 ? 0 : 1; j <= res; j++) points.push(this.#point(seg, j / res));
      this.send(this.line, "setPoints", { points });
    }
  }
}

export default Spline;
