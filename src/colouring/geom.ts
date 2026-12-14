/** Shared geometry + randomness helpers for the colouring page styles. */

export type Point = [number, number];
export type Poly = Point[];
export type Rng = () => number;

// ---------------------------------------------------------------------------
// Randomness
// ---------------------------------------------------------------------------

export const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
export const range = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);
export const int = (rng: Rng, lo: number, hi: number) => Math.floor(range(rng, lo, hi + 1)); // inclusive

// ---------------------------------------------------------------------------
// Path builder: describe a shape with curves, get back a polygon of points.
// Polygons are easy to clip, test and sample, unlike canvas paths.
// ---------------------------------------------------------------------------

export class Shape {
  pts: Point[] = [];
  private cur: Point = [0, 0];
  private steps: number;
  constructor(steps = 16) { this.steps = steps; }
  moveTo(x: number, y: number) { this.cur = [x, y]; this.pts.push([x, y]); return this; }
  lineTo(x: number, y: number) { this.cur = [x, y]; this.pts.push([x, y]); return this; }
  quad(cx: number, cy: number, x: number, y: number) {
    const [x0, y0] = this.cur;
    for (let i = 1; i <= this.steps; i++) {
      const t = i / this.steps, u = 1 - t;
      this.pts.push([u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y]);
    }
    this.cur = [x, y];
    return this;
  }
  cubic(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
    const [x0, y0] = this.cur;
    for (let i = 1; i <= this.steps; i++) {
      const t = i / this.steps, u = 1 - t;
      this.pts.push([
        u * u * u * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x,
        u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y,
      ]);
    }
    this.cur = [x, y];
    return this;
  }
  /** Arc around (cx, cy) from angle a0 to a1 (radians). */
  arc(cx: number, cy: number, r: number, a0: number, a1: number, ry = r) {
    const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 24)));
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      this.pts.push([cx + r * Math.cos(a), cy + ry * Math.sin(a)]);
    }
    this.cur = this.pts[this.pts.length - 1];
    return this;
  }
  done(): Poly { return this.pts; }
}

export const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 64): Poly =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Point;
  });

export const circle = (cx: number, cy: number, r: number, n = 64) => ellipse(cx, cy, r, r, n);

export const regular = (cx: number, cy: number, r: number, sides: number, rot = -Math.PI / 2): Poly =>
  Array.from({ length: sides }, (_, i) => {
    const a = rot + (i / sides) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Point;
  });

export const star = (cx: number, cy: number, r: number, inner: number, points: number, rot = -Math.PI / 2): Poly =>
  Array.from({ length: points * 2 }, (_, i) => {
    const a = rot + (i / (points * 2)) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : inner;
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)] as Point;
  });

// ---------------------------------------------------------------------------
// Transforms
// ---------------------------------------------------------------------------

export const mapPoly = (p: Poly, f: (pt: Point) => Point): Poly => p.map(f);

/** Fit a polygon set drawn in a 0–100 box into a target box, keeping its proportions. */
export function fitter(polys: Poly[], x: number, y: number, w: number, h: number, pad = 0) {
  const b = bboxOf(polys.flat());
  const s = Math.min((w - pad * 2) / (b.w || 1), (h - pad * 2) / (b.h || 1));
  const ox = x + (w - b.w * s) / 2 - b.x * s;
  const oy = y + (h - b.h * s) / 2 - b.y * s;
  const f = ([px, py]: Point): Point => [ox + px * s, oy + py * s];
  return { f, s, map: (p: Poly) => p.map(f) };
}

// ---------------------------------------------------------------------------
// Polygon maths
// ---------------------------------------------------------------------------

export function bboxOf(pts: Point[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (y < y0) y0 = y;
    if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function inPoly([x, y]: Point, poly: Poly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const inAny = (p: Point, polys: Poly[]) => polys.some((poly) => inPoly(p, poly));

export function area(poly: Poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(a / 2);
}

export function centroid(poly: Poly): Point {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    a += f; cx += (poly[j][0] + poly[i][0]) * f; cy += (poly[j][1] + poly[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) return poly[0];
  return [cx / (3 * a), cy / (3 * a)];
}

function segDist([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function edgeDist(p: Point, poly: Poly) {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(p, poly[j], poly[i]));
  return d;
}

/** The roomiest spot inside a polygon (good for writing a number in it). */
export function labelSpot(poly: Poly, step = 3): { p: Point; room: number } {
  const b = bboxOf(poly);
  let best: Point = centroid(poly), room = -1;
  for (let y = b.y + step / 2; y < b.y + b.h; y += step) {
    for (let x = b.x + step / 2; x < b.x + b.w; x += step) {
      const p: Point = [x, y];
      if (!inPoly(p, poly)) continue;
      const d = edgeDist(p, poly);
      if (d > room) { room = d; best = p; }
    }
  }
  return { p: best, room: Math.max(0, room) };
}

/** Keep the part of `poly` on the side where (p - m)·n <= 0. */
function clipHalf(poly: Poly, m: Point, n: Point): Poly {
  const out: Poly = [];
  const side = (p: Point) => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const sa = side(a), sb = side(b);
    if (sa <= 0) out.push(a);
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

/** Voronoi cells for each site, clipped to a rectangle. */
export function voronoi(sites: Point[], x: number, y: number, w: number, h: number): Poly[] {
  const box: Poly = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  return sites.map((s, i) => {
    const others = sites
      .map((o, j) => ({ o, j, d: (o[0] - s[0]) ** 2 + (o[1] - s[1]) ** 2 }))
      .filter((e) => e.j !== i)
      .sort((a, b) => a.d - b.d);
    let cell = box;
    for (const { o, d } of others) {
      // Once a neighbour is more than twice as far as the cell's furthest corner, it can't cut it.
      let far = 0;
      for (const v of cell) far = Math.max(far, (v[0] - s[0]) ** 2 + (v[1] - s[1]) ** 2);
      if (d > 4 * far) break;
      cell = clipHalf(cell, [(s[0] + o[0]) / 2, (s[1] + o[1]) / 2], [o[0] - s[0], o[1] - s[1]]);
      if (cell.length < 3) break;
    }
    return cell;
  });
}

/** Evenly spread random points (best-candidate sampling), optionally limited to a region. */
export function spreadPoints(
  rng: Rng, count: number, x: number, y: number, w: number, h: number,
  accept: (p: Point) => boolean = () => true, existing: Point[] = [],
): Point[] {
  const pts: Point[] = [];
  const all = [...existing];
  for (let k = 0; k < count; k++) {
    let best: Point | null = null, bestD = -1;
    for (let c = 0; c < 12; c++) {
      let p: Point | null = null;
      for (let tries = 0; tries < 40 && !p; tries++) {
        const q: Point = [x + rng() * w, y + rng() * h];
        if (accept(q)) p = q;
      }
      if (!p) continue;
      let d = Infinity;
      for (const e of all) d = Math.min(d, (e[0] - p[0]) ** 2 + (e[1] - p[1]) ** 2);
      if (d > bestD) { bestD = d; best = p; }
    }
    if (best) { pts.push(best); all.push(best); }
  }
  return pts;
}

/** Points every `gap` pixels along a polygon's outline. */
export function alongOutline(poly: Poly, gap: number): { p: Point; n: Point }[] {
  const out: { p: Point; n: Point }[] = [];
  let carry = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    const n: Point = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    let t = carry;
    while (t < len) {
      out.push({ p: [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len], n });
      t += gap;
    }
    carry = t - len;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Canvas helpers
// ---------------------------------------------------------------------------

export function tracePoly(ctx: CanvasRenderingContext2D | Path2D, poly: Poly, close = true) {
  if (!poly.length) return;
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  if (close) ctx.closePath();
}

export function pathOf(...polys: Poly[]): Path2D {
  const p = new Path2D();
  for (const poly of polys) tracePoly(p, poly);
  return p;
}

/** Fill white and outline a closed shape (white hides whatever was drawn underneath). */
export function solid(ctx: CanvasRenderingContext2D, poly: Poly) {
  ctx.beginPath();
  tracePoly(ctx, poly);
  ctx.fill();
  ctx.stroke();
}

export function line(ctx: CanvasRenderingContext2D, poly: Poly) {
  ctx.beginPath();
  tracePoly(ctx, poly, false);
  ctx.stroke();
}

/** A smooth sausage shape following a curve (arms, legs, tentacles, stalks). */
export function tube(spine: Point[], w0: number, w1 = w0): Poly {
  // Resample with a Catmull-Rom curve so the tube is smooth.
  const pts: Point[] = [];
  const P = (i: number) => spine[Math.max(0, Math.min(spine.length - 1, i))];
  for (let i = 0; i < spine.length - 1; i++) {
    for (let k = 0; k < 10; k++) {
      const t = k / 10, t2 = t * t, t3 = t2 * t;
      const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      pts.push([0, 1].map((d) =>
        0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3),
      ) as Point);
    }
  }
  pts.push(spine[spine.length - 1]);
  const left: Point[] = [], right: Point[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    const w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2;
    left.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
    right.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  // Round caps
  const end = pts[pts.length - 1], start = pts[0];
  const capEnd = new Shape().arc(end[0], end[1], w1 / 2,
    Math.atan2(left[left.length - 1][1] - end[1], left[left.length - 1][0] - end[0]),
    Math.atan2(left[left.length - 1][1] - end[1], left[left.length - 1][0] - end[0]) - Math.PI).done();
  const capStart = new Shape().arc(start[0], start[1], w0 / 2,
    Math.atan2(right[0][1] - start[1], right[0][0] - start[0]),
    Math.atan2(right[0][1] - start[1], right[0][0] - start[0]) - Math.PI).done();
  return [...left, ...capEnd, ...right.reverse(), ...capStart];
}
